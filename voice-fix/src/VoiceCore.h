// Voice FIX の処理エンジン（ボーカル抽出 → 風切音 → 残響）
//  数秒分の「窓」を裏のスレッドで処理し、真ん中の部分だけをつないで返す。
#pragma once
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <complex>
#include <condition_variable>
#include <cstring>
#include <map>
#include <memory>
#include <mutex>
#include <numeric>
#include <string>
#include <thread>
#include <vector>
#include <onnxruntime_cxx_api.h>
#if __APPLE__
 #include <sys/sysctl.h>
#endif

namespace voice {
using cf = std::complex<float>;
using Buf = std::vector<float>;
constexpr double pi = 3.14159265358979323846;

// 2・3・5 の倍数の長さに対応した FFT
class Fft {
public:
    explicit Fft (int size) : n (size), tw ((size_t) size), tmp ((size_t) size) {
        for (int i = 0; i < n; ++i) tw[(size_t) i] = { (float) std::cos (2 * pi * i / n), (float) -std::sin (2 * pi * i / n) };
        for (int m = n; m > 1;) for (int f : { 4, 2, 3, 5 }) if (m % f == 0) { fac.push_back (f); m /= f; break; }
    }
    void forward (std::vector<cf>& d) { tmp = d; rec (d.data(), tmp.data(), n, 1, 0); }
    void inverse (std::vector<cf>& d) {      // 1/n 済み
        for (auto& v : d) v = std::conj (v);
        forward (d);
        const float g = 1.0f / (float) n;
        for (auto& v : d) v = std::conj (v) * g;
    }
    const int n;
private:
    static cf mul (cf a, cf b) { return { a.real() * b.real() - a.imag() * b.imag(), a.real() * b.imag() + a.imag() * b.real() }; }
    void rec (cf* out, const cf* in, int len, int stride, size_t level) {
        if (len == 1) { *out = *in; return; }
        const int p = fac[level], m = len / p;
        for (int q = 0; q < p; ++q) rec (out + q * m, in + q * stride, m, stride * p, level + 1);
        cf t[5];
        for (int k = 0; k < m; ++k) {
            for (int q = 0; q < p; ++q) t[q] = q == 0 ? out[k] : mul (out[k + q * m], tw[(size_t) (q * k * stride)]);
            if (p == 2) { out[k] = t[0] + t[1]; out[k + m] = t[0] - t[1]; }
            else if (p == 4) {
                const cf a = t[0] + t[2], b = t[0] - t[2], c = t[1] + t[3], e = t[1] - t[3], d (e.imag(), -e.real());
                out[k] = a + c; out[k + m] = b + d; out[k + 2 * m] = a - c; out[k + 3 * m] = b - d;
            } else
                for (int r = 0; r < p; ++r) { cf s = t[0]; for (int q = 1; q < p; ++q) s += mul (t[q], tw[(size_t) (((q * r) % p) * (n / p))]); out[k + r * m] = s; }
        }
    }
    std::vector<cf> tw, tmp;
    std::vector<int> fac;
};

struct Spec { int frames = 0, bins = 0; std::vector<cf> d; cf* row (int t) { return d.data() + (size_t) t * (size_t) bins; } };

// 前後に余白を足した短時間フーリエ変換（中心合わせ）
class Stft {
public:
    Stft (int size, int hopSize, bool vorbis = false) : n (size), hop (hopSize), fft (size), win ((size_t) size), work ((size_t) size) {
        for (int i = 0; i < n; ++i) {
            if (vorbis) { const double s = std::sin (pi * (i + 0.5) / n); win[(size_t) i] = (float) std::sin (0.5 * pi * s * s); }
            else win[(size_t) i] = (float) (0.5 - 0.5 * std::cos (2 * pi * i / n));
        }
    }
    void analyse (const Buf& x, Spec& s, int frames = 0) {
        const int len = (int) x.size();
        s.frames = frames > 0 ? frames : len / hop + 1; s.bins = n / 2 + 1;
        s.d.resize ((size_t) s.frames * (size_t) s.bins);
        for (int t = 0; t < s.frames; ++t) {
            for (int i = 0; i < n; ++i) {
                int k = t * hop - n / 2 + i;
                if (k < 0) k = -k;
                if (k >= len) k = 2 * len - 2 - k;
                work[(size_t) i] = { (k >= 0 && k < len ? x[(size_t) k] : 0.0f) * win[(size_t) i], 0.0f };
            }
            fft.forward (work);
            std::copy_n (work.begin(), s.bins, s.row (t));
        }
    }
    void synthesise (Spec& s, Buf& x, int len) {
        x.assign ((size_t) len, 0.0f); norm.assign ((size_t) len, 0.0f);
        for (int t = 0; t < s.frames; ++t) {
            const cf* r = s.row (t);
            for (int i = 0; i < s.bins; ++i) work[(size_t) i] = r[i];
            work[0] = work[0].real(); work[(size_t) n / 2] = work[(size_t) n / 2].real();
            for (int i = 1; i < n / 2; ++i) work[(size_t) (n - i)] = std::conj (r[i]);
            fft.inverse (work);
            for (int i = 0; i < n; ++i) {
                const int k = t * hop - n / 2 + i;
                if (k < 0 || k >= len) continue;
                x[(size_t) k] += work[(size_t) i].real() * win[(size_t) i];
                norm[(size_t) k] += win[(size_t) i] * win[(size_t) i];
            }
        }
        for (int i = 0; i < len; ++i) x[(size_t) i] /= std::max (norm[(size_t) i], 1.0e-3f);
    }
    const int n, hop;
private:
    Fft fft;
    Buf win, norm;
    std::vector<cf> work;
};

// サンプルレート変換（遅れなし）
class Resampler {
public:
    Resampler (int from, int to) {
        const int g = std::gcd (from, to); up = to / g; down = from / g;
        const double cut = std::min (1.0, (double) to / from) * 0.96;
        half = (int) std::ceil (32 / cut);
        table.resize ((size_t) up * (size_t) (2 * half));
        for (int p = 0; p < up; ++p) {
            double sum = 0;
            float* h = &table[(size_t) p * (size_t) (2 * half)];
            for (int i = 0; i < 2 * half; ++i) {
                const double t = i - half + 1 - (double) p / up, w = std::abs (t) < half ? 0.5 + 0.5 * std::cos (pi * t / half) : 0;
                const double v = (std::abs (t) < 1e-9 ? 1.0 : std::sin (pi * t * cut) / (pi * t * cut)) * w;
                h[i] = (float) v; sum += v;
            }
            for (int i = 0; i < 2 * half; ++i) h[i] = (float) (h[i] / sum);
        }
    }
    void run (const Buf& in, Buf& out, int outLen) const {
        if (up == down) { out = in; out.resize ((size_t) outLen, 0.0f); return; }
        out.resize ((size_t) outLen);
        const int len = (int) in.size();
        for (int o = 0; o < outLen; ++o) {
            const long long pos = (long long) o * down;
            const int base = (int) (pos / up) - half + 1;
            const float* h = &table[(size_t) (pos % up) * (size_t) (2 * half)];
            float s = 0;
            for (int i = std::max (0, -base), e = std::min (2 * half, len - base); i < e; ++i) s += h[i] * in[(size_t) (base + i)];
            out[(size_t) o] = s;
        }
    }
private:
    int up = 1, down = 1, half = 32;
    Buf table;
};

inline Ort::Env& env() { static Ort::Env e (ORT_LOGGING_LEVEL_ERROR, "VoiceFIX"); return e; }

struct Net {
    std::unique_ptr<Ort::Session> s;
    std::vector<std::string> in, out;
    Net (const std::string& path, Ort::SessionOptions& o) {
        s = std::make_unique<Ort::Session> (env(), path.c_str(), o);
        Ort::AllocatorWithDefaultOptions a;
        for (size_t i = 0; i < s->GetInputCount(); ++i)  in.emplace_back (s->GetInputNameAllocated (i, a).get());
        for (size_t i = 0; i < s->GetOutputCount(); ++i) out.emplace_back (s->GetOutputNameAllocated (i, a).get());
    }
    std::map<std::string, Ort::Value> run (std::map<std::string, Ort::Value*> inputs) {
        std::vector<const char*> i, o; std::vector<OrtValue*> v; std::vector<OrtValue*> r (out.size(), nullptr);
        for (auto& k : in) { i.push_back (k.c_str()); v.push_back (*inputs.at (k)); }
        for (auto& k : out) o.push_back (k.c_str());
        Ort::ThrowOnError (Ort::GetApi().Run (*s, nullptr, i.data(), (const OrtValue* const*) v.data(), v.size(), o.data(), o.size(), r.data()));
        std::map<std::string, Ort::Value> m;
        for (size_t k = 0; k < out.size(); ++k) m.emplace (out[k], Ort::Value (r[k]));
        return m;
    }
};
inline Ort::Value tensor (Buf& d, std::vector<int64_t> shape) {
    static const auto mem = Ort::MemoryInfo::CreateCpu (OrtArenaAllocator, OrtMemTypeDefault);
    return Ort::Value::CreateTensor<float> (mem, d.data(), d.size(), shape.data(), shape.size());
}
// 速いほうのコアの数
inline int fastCores() {
    int n = (int) std::thread::hardware_concurrency();
   #if __APPLE__
    int p = 0; size_t size = sizeof (p);
    if (sysctlbyname ("hw.perflevel0.physicalcpu", &p, &size, nullptr, 0) == 0 && p > 0) n = p;
   #endif
    return std::max (1, std::min (8, n));
}
inline Ort::SessionOptions cpuOptions (int threads = fastCores()) {
    Ort::SessionOptions o;
    o.SetIntraOpNumThreads (threads);
    o.AddConfigEntry ("session.intra_op.allow_spinning", "0");
    return o;
}

// ボーカル抽出（44.1kHz・ステレオ・128 コマ）
class VocalModel {
public:
    static constexpr int rate = 44100, frames = 128, bins = 3072, length = 1024 * (frames - 1);
    explicit VocalModel (const std::string& path) : stft (7680, 1024) {
        auto o = cpuOptions();
        net = std::make_shared<Net> (path, o);
       #if __APPLE__
        accel = std::thread ([this, path] { tryAccelerator (path); });
       #endif
    }
    ~VocalModel() { if (accel.joinable()) accel.join(); }

    // exact：書き出し用。必ず正確なほうで計算する
    void run (Buf& l, Buf& r, bool exact = false) {
        Spec a, b; stft.analyse (l, a, frames); stft.analyse (r, b, frames);
        Buf x ((size_t) 4 * bins * frames, 0.0f);
        for (int t = 0; t < frames; ++t)
            for (int f = 3; f < bins; ++f) {
                const size_t k = (size_t) f * frames + (size_t) t, p = (size_t) bins * frames;
                x[k] = a.row (t)[f].real(); x[k + p] = a.row (t)[f].imag(); x[k + 2 * p] = b.row (t)[f].real(); x[k + 3 * p] = b.row (t)[f].imag();
            }
        auto in = tensor (x, { 1, 4, bins, frames });
        std::shared_ptr<Net> n; { std::lock_guard<std::mutex> g (m); n = quick != nullptr && ! exact ? quick : net; }
        auto res = n->run ({ { n->in[0], &in } });
        const float* y = res.at (n->out[0]).GetTensorData<float>();
        std::fill (a.d.begin(), a.d.end(), cf()); std::fill (b.d.begin(), b.d.end(), cf());
        for (int t = 0; t < frames; ++t)
            for (int f = 0; f < bins; ++f) {
                const size_t k = (size_t) f * frames + (size_t) t, p = (size_t) bins * frames;
                a.row (t)[f] = { y[k], y[k + p] }; b.row (t)[f] = { y[k + 2 * p], y[k + 3 * p] };
            }
        const int len = (int) l.size();
        stft.synthesise (a, l, len); stft.synthesise (b, r, len);
    }
    bool accelerated() { std::lock_guard<std::mutex> g (m); return quick != nullptr; }

private:
   #if __APPLE__
    // Core ML で動く版を裏で用意する。結果が同じで速ければ常に、わずかな差があるときは
    // CPU では再生に間に合わない場合の再生中だけ使う
    void tryAccelerator (const std::string& path) {
        try {
            auto o = cpuOptions();
            o.AppendExecutionProvider ("CoreML", { { "ModelFormat", "MLProgram" }, { "MLComputeUnits", "CPUAndGPU" }, { "RequireStaticInputShapes", "1" } });
            auto fast = std::make_shared<Net> (path, o);
            Buf x ((size_t) 4 * bins * frames);
            // 声に近い音（揺れる倍音＋少しの雑音）で比べる
            Buf w ((size_t) length); double ph = 0; unsigned s = 1;
            for (int i = 0; i < length; ++i) {
                const double t = (double) i / rate; double q = 0; ph += 2 * pi * (190 + 25 * std::sin (2 * pi * 1.7 * t)) / rate;
                for (int h = 1; h < 25; ++h) q += std::sin (ph * h) / h;
                s = s * 1664525u + 1013904223u;
                w[(size_t) i] = (float) (q * 0.15 * (0.6 + 0.4 * std::sin (2 * pi * 2.3 * t)) + ((double) (s >> 8) / 8388608.0 - 1.0) * 0.01);
            }
            Stft f0 (7680, 1024); Spec sp; f0.analyse (w, sp, frames);
            for (int t = 0; t < frames; ++t) for (int f = 3; f < bins; ++f) for (int c = 0; c < 4; ++c)
                x[((size_t) c * bins + (size_t) f) * frames + (size_t) t] = c % 2 == 0 ? sp.row (t)[f].real() : sp.row (t)[f].imag();
            auto in = tensor (x, { 1, 4, bins, frames });
            auto time = [&] (Net& n, Buf& out) {
                n.run ({ { n.in[0], &in } });
                const auto t0 = std::chrono::steady_clock::now();
                auto r = n.run ({ { n.in[0], &in } });
                const double sec = std::chrono::duration<double> (std::chrono::steady_clock::now() - t0).count();
                const float* p = r.at (n.out[0]).GetTensorData<float>(); out.assign (p, p + x.size());
                return sec;
            };
            Buf ya, yb; const double tc = time (*net, ya), tf = time (*fast, yb);
            double e = 0, p = 0; for (size_t i = 0; i < ya.size(); ++i) { e += (ya[i] - yb[i]) * (ya[i] - yb[i]); p += x[i] * x[i]; }
            cpuSec = tc; fastSec = tf; errorDb = 10 * std::log10 (e / p + 1.0e-20);
            const bool same = errorDb < -40, close = errorDb < -20 && (tc > playbackLimit || alwaysQuick);
            if (tf < tc && (same || close)) { std::lock_guard<std::mutex> g (m); quick = fast; if (same) net = fast; }
        } catch (const std::exception& e) { note = e.what(); }
    }
   #endif
public:
    static constexpr double playbackLimit = 0.9;      // 1 窓にかけてよい秒数（区切りは 1.7 秒）
    static inline bool alwaysQuick = false;           // 確認用
    double cpuSec = 0, fastSec = 0, errorDb = 0; std::string note;
    void waitAccelerator() { if (accel.joinable()) accel.join(); }
private:
    Stft stft;
    std::mutex m;
    std::shared_ptr<Net> net, quick;
    std::thread accel;
};

// 風切音の除去（48kHz・モノラル）。声の成分を残すノイズ除去を、低い帯域だけに使う
class WindModel {
public:
    static constexpr int rate = 48000, nErb = 32, nDf = 96;
    explicit WindModel (const std::string& dir) : stft (960, 480, true) {
        auto o = cpuOptions (std::min (2, fastCores()));
        enc = std::make_unique<Net> (dir + "/enc.onnx", o);
        erbDec = std::make_unique<Net> (dir + "/erb_dec.onnx", o);
        dfDec = std::make_unique<Net> (dir + "/df_dec.onnx", o);
        const double q = 24.7 * 9.265, step = 9.265 * std::log1p (24000 / q) / nErb;
        int prev = 0, over = 0, sum = 0;
        for (int i = 1; i <= nErb; ++i) {
            const int fb = (int) std::lround (q * (std::exp (i * step / 9.265) - 1) / 50);
            int k = fb - prev - over;
            if (k < 2) { over = 2 - k; k = 2; } else over = 0;
            edge[i] = edge[i - 1] + k; prev = fb;
        }
        (void) sum; edge[nErb] = 481;
    }
    void run (Buf& x, float amount, float topHz) {
        Spec s; stft.analyse (x, s);
        const int T = s.frames; const float g = 1.0f / 960.0f, a = 0.99f;
        Buf fe ((size_t) T * nErb, 0.0f), fs ((size_t) 2 * T * nDf, 0.0f), erb ((size_t) T * nErb);
        for (int t = 0; t < T; ++t) for (int b = 0; b < nErb; ++b) {
            float p = 0; for (int f = edge[b]; f < edge[b + 1]; ++f) p += std::norm (s.row (t)[f] * g);
            erb[(size_t) (t * nErb + b)] = 10.0f * std::log10 (p / (float) (edge[b + 1] - edge[b]) + 1.0e-10f);
        }
        const int warm = std::min (T, 100);
        for (int b = 0; b < nErb; ++b) {
            float m = 0; for (int t = 0; t < warm; ++t) m += erb[(size_t) (t * nErb + b)] / (float) warm;
            for (int t = 0; t < T; ++t) {
                const float e = erb[(size_t) (t * nErb + b)]; m = e * (1 - a) + m * a;
                if (t >= 2) fe[(size_t) ((t - 2) * nErb + b)] = (e - m) / 40.0f;   // 2 コマ先読み
            }
        }
        for (int f = 0; f < nDf; ++f) {
            float m = 1.0e-9f; for (int t = 0; t < warm; ++t) m += std::abs (s.row (t)[f]) * g / (float) warm;
            for (int t = 0; t < T; ++t) {
                const cf v = s.row (t)[f] * g; m = std::max (1.0e-12f, std::abs (v) * (1 - a) + m * a);
                if (t < 2) continue;
                const size_t k = (size_t) ((t - 2) * nDf + f); const float q = 1.0f / std::sqrt (m);
                fs[k] = v.real() * q; fs[k + (size_t) T * nDf] = v.imag() * q;
            }
        }
        auto te = tensor (fe, { 1, 1, T, nErb }), ts = tensor (fs, { 1, 2, T, nDf });
        auto e = enc->run ({ { "feat_erb", &te }, { "feat_spec", &ts } });
        auto m = erbDec->run ({ { "emb", &e.at ("emb") }, { "e3", &e.at ("e3") }, { "e2", &e.at ("e2") }, { "e1", &e.at ("e1") }, { "e0", &e.at ("e0") } });
        auto c = dfDec->run ({ { "emb", &e.at ("emb") }, { "c0", &e.at ("c0") } });
        const float* mask = m.at ("m").GetTensorData<float>(); const float* co = c.at ("coefs").GetTensorData<float>();
        Spec y = s;
        const int stop = std::min (s.bins, (int) (topHz * 1.5f / 50.0f) + 1);
        for (int t = 0; t < T; ++t)
            for (int b = 0; b < nErb; ++b)
                for (int f = edge[b]; f < std::min (stop, edge[b + 1]); ++f) {
                    cf v = s.row (t)[f] * mask[t * nErb + b];
                    if (f < nDf) {
                        v = {};
                        for (int o = 0; o < 5; ++o) {
                            const int k = t - 2 + o; if (k < 0 || k >= T) continue;
                            const float* p = co + ((size_t) t * nDf + (size_t) f) * 10 + o * 2;
                            v += s.row (k)[f] * cf (p[0], p[1]);
                        }
                    }
                    const float w = amount * std::min (1.0f, std::max (0.0f, (topHz * 1.5f - (float) f * 50.0f) / (topHz * 0.5f)));
                    y.row (t)[f] = s.row (t)[f] + (v - s.row (t)[f]) * w;
                }
        const Buf before = x;
        stft.synthesise (y, x, (int) x.size());
        keepTones (before, x);
    }
private:
    // 風は音程を持たない。まわりの周波数より飛び抜けて強い成分（歌声の倍音など）は元に戻す
    void keepTones (const Buf& before, Buf& after) {
        const int len = (int) before.size();
        Buf cut (before); for (int i = 0; i < len; ++i) cut[(size_t) i] -= after[(size_t) i];
        Spec a, d; tone.analyse (before, a); tone.analyse (cut, d);
        const int T = a.frames, lo = 7, hi = 1024, side = 8;     // 82Hz 〜 12kHz
        Buf p ((size_t) T * (size_t) hi), near; Spec back = d; std::fill (back.d.begin(), back.d.end(), cf());
        for (int t = 0; t < T; ++t) for (int f = 0; f < hi; ++f) p[(size_t) (t * hi + f)] = std::norm (a.row (t)[f]);
        for (int t = 0; t < T; ++t)
            for (int f = lo; f < hi - side; ++f) {
                auto at = [&] (int q) { return (p[(size_t) (std::max (0, t - 1) * hi + q)] + p[(size_t) (t * hi + q)] + p[(size_t) (std::min (T - 1, t + 1) * hi + q)]) / 3.0f; };
                const float me = at (f); if (me < 1.0e-8f) continue;
                // 左右それぞれの谷の高いほうを、まわりの高さとする（低い音ほど強い風の坂を山と間違えない）
                float l = me, r = me;
                for (int q = 1; q <= side; ++q) { l = std::min (l, at (std::max (0, f - q))); r = std::min (r, at (f + q)); }
                const float k = std::min (1.0f, std::max (0.0f, std::log10 (me / (std::max (l, r) + 1.0e-12f)) - 1.2f));   // 12dB から 22dB
                back.row (t)[f] = d.row (t)[f] * k;
            }
        Buf b; tone.synthesise (back, b, len);
        for (int i = 0; i < len; ++i) after[(size_t) i] += b[(size_t) i];
    }
    Stft stft, tone { 4096, 1024 };
    int edge[nErb + 1] = {};
    std::unique_ptr<Net> enc, erbDec, dfDec;
};

// 残響の除去：過去の音から響きを予測して引き（WPE）、残った響きを抑える
class Dereverb {
public:
    explicit Dereverb (double sampleRate) : sr (sampleRate), scale (sampleRate > 100000 ? 4 : sampleRate > 60000 ? 2 : 1),
        wide (2048 * scale, 1024 * scale), fine (1024 * scale, 256 * scale) {}
    void run (std::vector<Buf>& ch, float amount, float seconds) {
        const int C = (int) ch.size(), len = (int) ch[0].size();
        std::vector<Spec> s ((size_t) C);
        for (int c = 0; c < C; ++c) wide.analyse (ch[(size_t) c], s[(size_t) c]);
        const float wet = std::min (1.0f, amount * 2.0f);
        predict (s, wet, std::pow (10.0, -6.0 * wide.hop / sr / seconds));
        for (int c = 0; c < C; ++c) wide.synthesise (s[(size_t) c], ch[(size_t) c], len);
        suppress (ch, amount * 1.0f, seconds);
    }
private:
    using cd = std::complex<double>;
    static constexpr int taps = 10, delay = 2;
    void predict (std::vector<Spec>& s, float wet, double dec) {
        constexpr double cap = 0.4;
        const int T = s[0].frames, C = (int) s.size();
        std::vector<double> pw ((size_t) T), lam ((size_t) T);
        std::vector<std::vector<cd>> d ((size_t) C, std::vector<cd> ((size_t) T)), z = d;
        for (int f = 0; f < s[0].bins; ++f) {
            for (int c = 0; c < C; ++c) for (int t = 0; t < T; ++t) d[(size_t) c][(size_t) t] = z[(size_t) c][(size_t) t] = s[(size_t) c].row (t)[f];
            for (int it = 0; it < 3; ++it) {
                double mean = 0;
                for (int t = 0; t < T; ++t) { pw[(size_t) t] = 0; for (int c = 0; c < C; ++c) pw[(size_t) t] += std::norm (d[(size_t) c][(size_t) t]) / C; mean += pw[(size_t) t] / T; }
                if (mean < 1.0e-10) break;
                for (int t = 0; t < T; ++t) lam[(size_t) t] = 1.0 / std::max ((pw[(size_t) std::max (0, t - 1)] + pw[(size_t) t] + pw[(size_t) std::min (T - 1, t + 1)]) / 3, mean * 1.0e-5);
                for (int c = 0; c < C; ++c) solve (z[(size_t) c], d[(size_t) c], lam, T);
            }
            // 引く量は「部屋の響きとしてあり得る大きさ」まで（伸ばした歌声を消さないため）
            std::vector<double>& e = pw; double run = 0;
            for (int t = 0; t < T; ++t) { e[(size_t) t] = 0; for (int c = 0; c < C; ++c) e[(size_t) t] += std::norm (z[(size_t) c][(size_t) t]) / C; }
            for (int t = 0; t < T; ++t) { run = std::max (run * dec, t >= delay ? e[(size_t) (t - delay)] * std::pow (dec, (double) delay) : 0.0); lam[(size_t) t] = std::sqrt (run) * cap; }
            for (int c = 0; c < C; ++c) for (int t = 0; t < T; ++t) {
                cd q = d[(size_t) c][(size_t) t] - z[(size_t) c][(size_t) t];
                const double a = std::abs (q); if (a > lam[(size_t) t]) q *= lam[(size_t) t] / a;
                const cd v = z[(size_t) c][(size_t) t] + q * (double) wet; s[(size_t) c].row (t)[f] = { (float) v.real(), (float) v.imag() }; }
        }
    }
    static void solve (const std::vector<cd>& z, std::vector<cd>& d, const std::vector<double>& lam, int T) {
        cd R[taps][taps] = {}, r[taps] = {};
        for (int t = delay; t < T; ++t) {
            const int n = std::min (taps, t - delay + 1);
            for (int i = 0; i < n; ++i) {
                const cd zi = z[(size_t) (t - delay - i)] * lam[(size_t) t];
                for (int j = 0; j <= i; ++j) R[i][j] += zi * std::conj (z[(size_t) (t - delay - j)]);
                r[i] += zi * std::conj (z[(size_t) t]);
            }
        }
        double tr = 0; for (int i = 0; i < taps; ++i) tr += R[i][i].real();
        for (int i = 0; i < taps; ++i) {   // コレスキー分解
            for (int j = 0; j <= i; ++j) {
                cd s = R[i][j]; if (i == j) s += 1.0e-6 * (1.0e-12 + tr / taps);
                for (int k = 0; k < j; ++k) s -= R[i][k] * std::conj (R[j][k]);
                R[i][j] = i == j ? cd (std::sqrt (std::max (s.real(), 1.0e-30))) : s / R[j][j].real();
            }
            for (int k = 0; k < i; ++k) r[i] -= R[i][k] * r[k];
            r[i] /= R[i][i].real();
        }
        for (int i = taps - 1; i >= 0; --i) { for (int k = i + 1; k < taps; ++k) r[i] -= std::conj (R[k][i]) * r[k]; r[i] /= R[i][i].real(); }
        for (int t = 0; t < T; ++t) { cd v = z[(size_t) t]; for (int i = 0; i < taps && t - delay - i >= 0; ++i) v -= std::conj (r[i]) * z[(size_t) (t - delay - i)]; d[(size_t) t] = v; }
    }
    void suppress (std::vector<Buf>& ch, float beta, float t60) {
        const int C = (int) ch.size(), len = (int) ch[0].size();
        std::vector<Spec> s ((size_t) C);
        for (int c = 0; c < C; ++c) fine.analyse (ch[(size_t) c], s[(size_t) c]);
        const int T = s[0].frames, B = s[0].bins, D = std::max (1, (int) (0.04 * sr / fine.hop));
        const float dec = (float) std::pow (10.0, -6.0 * fine.hop / sr / t60), far = std::pow (dec, (float) D);
        const float steady = 0.95f * std::sqrt (far);     // 音が続いているときの比率。これを超えた分＝減衰中だけ抑える
        Buf late ((size_t) (T + 1) * (size_t) B, 0.0f), sm ((size_t) B, 0.0f), g ((size_t) B, 1.0f);
        for (int t = 0; t < T; ++t) {
            for (int f = 0; f < B; ++f) {
                float p = 0; for (auto& x : s) p += std::norm (x.row (t)[f]) / (float) C;
                late[(size_t) ((t + 1) * B + f)] = late[(size_t) (t * B + f)] * dec + (1 - dec) * p;
                sm[(size_t) f] = 0.6f * p + 0.4f * sm[(size_t) f];
                const float l = t >= D ? late[(size_t) ((t - D) * B + f)] * far : 0.0f;
                g[(size_t) f] = std::max (0.1f, 1.0f - beta * std::max (0.0f, std::sqrt (l / (sm[(size_t) f] + 1.0e-14f)) - steady) / (1.0f - steady));
            }
            for (int f = 0; f < B; ++f) {
                const float v = (g[(size_t) std::max (0, f - 1)] + g[(size_t) f] + g[(size_t) std::min (B - 1, f + 1)]) / 3.0f;
                for (auto& x : s) x.row (t)[f] *= v;
            }
        }
        for (int c = 0; c < C; ++c) fine.synthesise (s[(size_t) c], ch[(size_t) c], len);
    }
    double sr; int scale; Stft wide, fine;
};

struct Settings {
    float vocal = 0, wind = 0, reverb = 0;      // 0..1
    float windTop = 2000.0f, reverbSec = 0.4f;
    bool exact = false;                         // 書き出し中
    bool any() const { return vocal > 0 || wind > 0 || reverb > 0; }
};

// 流れてくる音を窓に切り、裏のスレッドで処理してつなぐ
class Engine {
public:
    explicit Engine (std::string modelDir) : dir (std::move (modelDir)) {}
    ~Engine() { stop(); }

    // 音が止まっているときに呼ぶ
    void configure (double sampleRate, int channels, const Settings& st) {
        const bool heavyNew = st.vocal > 0, onNew = st.any();
        if (sampleRate == sr && channels == chans && heavyNew == heavy && onNew == on) { settings (st); return; }
        stop();
        sr = sampleRate; chans = channels; heavy = heavyNew; on = onNew; settings (st);
        if (! on) return;
        window = (int) (heavy ? std::ceil ((double) VocalModel::length * sr / VocalModel::rate) : 2.6 * sr);
        hop    = (int) ((heavy ? 1.70 : 0.30) * sr);
        fade   = (int) (0.02 * sr);
        right  = (int) ((heavy ? 0.45 : 0.08) * sr);
        ring.assign ((size_t) chans, Buf ((size_t) window, 0.0f));
        cur.assign ((size_t) chans, Buf ((size_t) (hop + fade), 0.0f)); next = tail = cur;
        ringPos = count = 0; submitted = finished = 0; quit = false;
        thread = std::thread ([this] { work(); });
    }
    void settings (const Settings& st) { std::lock_guard<std::mutex> g (m); set = st; if (! heavy) set.vocal = 0; }
    int latency() const { return on ? 2 * hop + right : 0; }
    bool active() const { return on; }
    bool usesVocal() const { return heavy; }
    bool loading() const { return busyLoading; }
    std::string error() { std::lock_guard<std::mutex> g (m); return err; }

    void reset() {
        if (! on) return;
        { std::unique_lock<std::mutex> g (m); cv.wait (g, [this] { return finished == submitted; }); }
        for (auto* v : { &ring, &cur, &tail, &next }) for (auto& b : *v) std::fill (b.begin(), b.end(), 0.0f);
        ringPos = count = 0;
    }

    void process (float* frame) {      // 1 サンプル（全チャンネル）を入れ替える
        for (int c = 0; c < chans; ++c) {
            ring[(size_t) c][(size_t) ringPos] = frame[c];
            float y = cur[(size_t) c][(size_t) count];
            if (count < fade) { const float k = (float) count / (float) fade; y = tail[(size_t) c][(size_t) count] * (1 - k) + y * k; }
            frame[c] = y;
        }
        if (++ringPos == window) ringPos = 0;
        if (++count == hop) { count = 0; turn(); }
    }

private:
    void turn() {
        std::unique_lock<std::mutex> g (m);
        // 間に合わないときは待つ（書き出しで未処理の音が混ざらないように）
        cv.wait (g, [this] { return finished == submitted; });
        for (int c = 0; c < chans; ++c) {
            for (int i = 0; i < fade; ++i) tail[(size_t) c][(size_t) i] = cur[(size_t) c][(size_t) (hop + i)];
            std::swap (cur[(size_t) c], next[(size_t) c]);
        }
        job.resize ((size_t) chans);
        for (int c = 0; c < chans; ++c) {
            job[(size_t) c].resize ((size_t) window);
            const auto& r = ring[(size_t) c];
            std::copy (r.begin() + ringPos, r.end(), job[(size_t) c].begin());
            std::copy (r.begin(), r.begin() + ringPos, job[(size_t) c].end() - ringPos);
        }
        ++submitted; cv.notify_all();
    }
    void stop() {
        if (! thread.joinable()) return;
        { std::lock_guard<std::mutex> g (m); quit = true; } cv.notify_all();
        thread.join();
    }
    void work() {
        while (true) {
            Settings st;
            {
                std::unique_lock<std::mutex> g (m);
                if (! quit && finished == submitted) { g.unlock(); load(); g.lock(); }   // 部品は先に読み込んでおく
                cv.wait (g, [this] { return quit || finished != submitted; });
                if (quit) { finished = submitted; cv.notify_all(); return; }
                st = set;
            }
            load();
            try { render (job, st); }
            catch (const std::exception& e) { std::lock_guard<std::mutex> g (m); err = e.what(); }
            const int from = window - right - hop;
            {
                std::lock_guard<std::mutex> g (m);
                for (int c = 0; c < chans; ++c) std::copy_n (job[(size_t) c].begin() + from, hop + fade, next[(size_t) c].begin());
                finished = submitted;
            }
            cv.notify_all();
        }
    }
    void load() {
        Settings st; { std::lock_guard<std::mutex> g (m); st = set; }
        const bool v = st.vocal > 0 && ! vocal, w = st.wind > 0 && ! wind;
        if (! v && ! w) return;
        busyLoading = true;
        try {
            if (v) vocal = std::make_unique<VocalModel> (dir + "/vocal.onnx");
            if (w) wind  = std::make_unique<WindModel> (dir);
        } catch (const std::exception& e) { std::lock_guard<std::mutex> g (m); err = e.what(); }
        busyLoading = false;
    }
    void render (std::vector<Buf>& x, const Settings& st) {
        float peak = 0; for (auto& b : x) for (float v : b) peak = std::max (peak, std::abs (v));
        if (peak < 1.0e-5f) return;
        const int len = (int) x[0].size();
        const bool same = x.size() < 2 || x[0] == x[1];     // 左右が同じなら計算は 1 回で済ませる
        if (st.vocal > 0 && vocal) {
            Resampler dn ((int) sr, VocalModel::rate), up (VocalModel::rate, (int) sr);
            Buf l, r; dn.run (x[0], l, VocalModel::length); if (x.size() > 1) dn.run (x[1], r, VocalModel::length); else r = l;
            vocal->run (l, r, st.exact);
            Buf y;
            for (size_t c = 0; c < x.size(); ++c) { up.run (c == 0 ? l : r, y, len); for (int i = 0; i < len; ++i) x[c][(size_t) i] += (y[(size_t) i] - x[c][(size_t) i]) * st.vocal; }
        }
        std::vector<Buf> one;
        std::vector<Buf>* w = &x;
        if (same && x.size() > 1) { one.push_back (x[0]); if (st.vocal > 0) for (int i = 0; i < len; ++i) one[0][(size_t) i] = 0.5f * (x[0][(size_t) i] + x[1][(size_t) i]); w = &one; }
        if (st.wind > 0 && wind) {
            Resampler dn ((int) sr, WindModel::rate), up (WindModel::rate, (int) sr);
            const int n = (int) ((long long) len * WindModel::rate / (int) sr);
            for (auto& b : *w) {
                Buf a, d, y; dn.run (b, a, n); d = a;
                wind->run (d, st.wind, st.windTop);
                for (int i = 0; i < n; ++i) d[(size_t) i] -= a[(size_t) i];      // 引いた分だけを戻す（高い音はそのまま）
                up.run (d, y, len);
                for (int i = 0; i < len; ++i) b[(size_t) i] += y[(size_t) i];
            }
        }
        if (st.reverb > 0) {
            if (! dereverb || dereverbRate != sr) { dereverb = std::make_unique<Dereverb> (sr); dereverbRate = sr; }
            dereverb->run (*w, st.reverb, st.reverbSec);
        }
        if (w == &one) x[0] = x[1] = one[0];
    }

    std::string dir, err;
    double sr = 0, dereverbRate = 0;
    int chans = 0, window = 0, hop = 0, right = 0, fade = 0, ringPos = 0, count = 0;
    bool heavy = false, on = false, quit = false;
    std::atomic<bool> busyLoading { false };
    long long submitted = 0, finished = 0;
    Settings set;
    std::vector<Buf> ring, cur, next, tail, job;
    std::mutex m; std::condition_variable cv; std::thread thread;
    std::unique_ptr<WindModel> wind; std::unique_ptr<Dereverb> dereverb;
public:
    std::unique_ptr<VocalModel> vocal;
};
} // namespace voice
