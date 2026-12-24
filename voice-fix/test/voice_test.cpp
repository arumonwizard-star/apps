// ボーカル抽出・風切音・残響の確認：流しながら処理し、元の音にどれだけ近づくかを数値で見る
//  使い方: voice_test third_party
#include "../src/VoiceCore.h"
#include <cstdio>
#include <fstream>
#include <random>
using namespace voice;

static Buf readWav (const std::string& p) {   // 16bit モノラル
    std::ifstream f (p, std::ios::binary); std::vector<char> d ((std::istreambuf_iterator<char> (f)), {});
    size_t at = 12; int bits = 16, ch = 1, fmt = 1;
    while (at + 8 < d.size()) {
        unsigned n; std::memcpy (&n, &d[at + 4], 4);
        if (! std::memcmp (&d[at], "fmt ", 4)) { short a; std::memcpy (&a, &d[at + 8], 2); fmt = a; std::memcpy (&a, &d[at + 10], 2); ch = a; std::memcpy (&a, &d[at + 22], 2); bits = a; }
        if (! std::memcmp (&d[at], "data", 4)) {
            Buf o; n = std::min<unsigned> (n, (unsigned) (d.size() - at - 8));
            const int by = bits / 8;
            for (size_t i = at + 8; i + (size_t) by <= at + 8 + n; i += (size_t) (by * ch)) {
                if (bits == 16) { short s; std::memcpy (&s, &d[i], 2); o.push_back (s / 32768.0f); }
                else if (fmt == 3 || bits == 32) { float s; std::memcpy (&s, &d[i], 4); o.push_back (s); }
                else { int s = ((unsigned char) d[i] << 8) | ((unsigned char) d[i + 1] << 16) | (d[i + 2] << 24); o.push_back ((float) s / 2147483648.0f); }
            }
            return o;
        }
        at += 8 + n + (n & 1);
    }
    std::abort();
}
static double sdr (const Buf& r, const Buf& e, size_t from) {
    double re = 0, rr = 0, n = 0; const size_t m = std::min (r.size(), e.size());
    for (size_t i = from; i < m; ++i) { re += (double) r[i] * e[i]; rr += (double) r[i] * r[i]; }
    const double a = re / rr;
    for (size_t i = from; i < m; ++i) { const double d = e[i] - a * r[i]; n += d * d; }
    return 10 * std::log10 (a * a * rr / n);
}
static double tail (const Buf& ref, const Buf& e, double sr) {   // 元が静かな所に残る音
    const size_t w = (size_t) (sr * 0.02), n = std::min (ref.size(), e.size()) / w; double mx = 0, s = 0; int k = 0;
    auto p = [&] (const Buf& b, size_t i) { double q = 0; for (size_t j = 0; j < w; ++j) q += b[i * w + j] * b[i * w + j]; return q; };
    for (size_t i = 0; i < n; ++i) mx = std::max (mx, p (ref, i));
    for (size_t i = 0; i < n; ++i) if (p (ref, i) < mx * 1e-3) { s += p (e, i); ++k; }
    return 10 * std::log10 (s / k / mx);
}
static double rtf = 0;
static Buf stream (Engine& e, const Buf& x, double sr, const Settings& s, int ch = 2) {
    e.configure (sr, ch, s); e.reset();
    Buf o; const int L = e.latency(); float f[2];
    const auto t0 = std::chrono::steady_clock::now();
    for (size_t i = 0; i < x.size() + (size_t) L; ++i) { f[0] = f[1] = i < x.size() ? x[i] : 0.0f; if (e.active()) e.process (f); if ((int) i >= L) o.push_back (f[0]); }
    rtf = std::chrono::duration<double> (std::chrono::steady_clock::now() - t0).count() / ((double) x.size() / sr);
    return o;
}

int main (int, char** argv) {
    const std::string dir = argv[1]; int bad = 0;
    auto check = [&] (const char* name, double before, double after, double need) {
        const bool ok = after - before >= need; bad += ! ok;
        std::printf ("%s %s : %.1f -> %.1f dB  計算 %.2f 倍\n", ok ? "OK" : "NG", name, before, after, rtf); std::fflush (stdout);
    };
    const Buf clean48 = readWav (dir + "/audio/clean.wav"), rir48 = readWav (dir + "/audio/rir.wav");
    VocalModel::alwaysQuick = true;
    Engine e (dir + "/models");
    for (int sr : { 48000, 44100, 96000 }) {
        Resampler rs (48000, sr); Buf c, ir; const double k = sr / 48000.0;
        rs.run (clean48, c, (int) (clean48.size() * k)); rs.run (rir48, ir, (int) (rir48.size() * k));
        const size_t n = c.size(); std::mt19937 rng (1); std::normal_distribution<float> nd; std::printf ("== %d Hz\n", sr);
        double ce = 0; for (float v : c) ce += v * v;
        auto mix = [&] (Buf noise, double snr) { double ne = 0; for (float v : noise) ne += v * v; const float g = (float) std::sqrt (ce / ne * std::pow (10, -snr / 10)); Buf o = c; for (size_t i = 0; i < n; ++i) o[i] += noise[i] * g; return o; };
        // 風：低い音に偏った、強さの揺れる雑音
        Buf wind (n); float a = 0, b = 0, g = 0, gt = 0;
        for (size_t i = 0; i < n; ++i) { if (i % (size_t) (sr / 8) == 0) gt = std::abs (nd (rng)); g += (gt - g) * 6.0f / (float) sr; a += (nd (rng) - a) * 2.0f * 3.14f * 90 / (float) sr; b += (a - b) * 2.0f * 3.14f * 250 / (float) sr; wind[i] = b * (g * g + 0.05f); }
        for (double snr : { 0.0, -10.0 }) { const Buf x = mix (wind, snr); Settings s; s.wind = 1; const Buf y = stream (e, x, sr, s); check (snr < 0 ? "風切音（強風）" : "風切音", sdr (c, x, (size_t) sr / 2), sdr (c, y, (size_t) sr / 2), 12); }
        // 残響
        size_t pk = 0; for (size_t i = 0; i < ir.size(); ++i) if (std::abs (ir[i]) > std::abs (ir[pk])) pk = i;
        Buf wet (n, 0.0f), early (n, 0.0f);
        for (size_t i = 0; i < n; ++i) { const size_t m = std::min (ir.size(), i + 1); float w = 0, q = 0; for (size_t j = 0; j < m; ++j) { w += ir[j] * c[i - j]; if (j < pk + (size_t) (0.03 * sr)) q = w; } wet[i] = w; early[i] = q; }
        { Settings s; s.reverb = 1; const Buf y = stream (e, wet, sr, s); check ("残響（近さ）", sdr (early, wet, (size_t) sr / 2), sdr (early, y, (size_t) sr / 2), 0.8);
          check ("残響（響きの減り）", -tail (early, wet, sr), -tail (early, y, sr), 5); }
        // 歌の伸ばした音（ビブラート付き）を残響と間違えて消さない
        Buf song (n, 0.0f); double ph = 0; const double notes[] = { 220, 262, 330, 294 };
        for (size_t i = 0; i < n; ++i) {
            const double t = (double) i / sr, u = std::fmod (t, 1.6); const double f = notes[(int) (t / 1.6) % 4] * (1 + 0.012 * std::sin (2 * pi * 5.5 * t) * std::min (1.0, u));
            ph += 2 * pi * f / sr; double v = 0; for (int h = 1; h < 20; ++h) v += std::sin (ph * h) / (h * (1 + std::pow ((h * f - 800) / 900, 2)));
            song[i] = (float) (v * 0.3 * std::min (1.0, u * 20) * std::min (1.0, std::max (0.0, (1.4 - u) * 15)));
        }
        for (int k3 = 0; k3 < 2; ++k3) { Settings s; (k3 ? s.wind : s.reverb) = 1; const Buf y = stream (e, song, sr, s); double a = 0, b2 = 0; for (size_t i = (size_t) sr; i < n; ++i) { a += song[i] * song[i]; b2 += y[i] * y[i]; } check (k3 ? "伸ばした歌声の音量（風切音）" : "伸ばした歌声の音量（残響）", -3, 10 * std::log10 (b2 / a), 0); }
        // 伴奏：和音・低音・打楽器
        Buf mus (n, 0.0f); const double fr[] = { 220, 262, 330, 196, 247, 294 };
        for (size_t k2 = 0; k2 * (size_t) sr / 2 < n; ++k2) for (size_t i = k2 * (size_t) sr / 2, j = 0; i < n && j < (size_t) sr; ++i, ++j) {
            const double t = (double) j / sr; double v = std::sin (2 * pi * 60 * t) * std::exp (-t * 12) + nd (rng) * std::exp (-t * 40) * 0.7;
            for (double r : { 1.0, 1.5, 2.0 }) for (int h = 1; h < 6; ++h) v += std::sin (2 * pi * fr[k2 % 6] * r * h * t) * std::exp (-t * 4) / h / 3;
            mus[i] += (float) v;
        }
        if (sr != 96000) {
            const Buf x = mix (mus, 0); Settings s; s.vocal = 1; Settings s0 = s; s0.exact = true; const Buf y = stream (e, x, sr, s0); check ("ボーカル抽出", sdr (c, x, (size_t) sr / 2), sdr (c, y, (size_t) sr / 2), 12);
           #if __APPLE__
            if (sr == 48000) {
                e.vocal->waitAccelerator();
                std::printf ("GPU 使用 %d  1窓 CPU %.2f 秒 / GPU %.2f 秒  差 %.1f dB %s\n", e.vocal->accelerated(), e.vocal->cpuSec, e.vocal->fastSec, e.vocal->errorDb, e.vocal->note.c_str());
                const Buf g2 = stream (e, x, sr, s); check ("ボーカル抽出（再生用）", sdr (c, x, (size_t) sr / 2), sdr (c, g2, (size_t) sr / 2), 12);
                std::printf ("コア %d  再生用と書き出し用の近さ %.1f dB\n", fastCores(), sdr (y, g2, (size_t) sr / 2));
                Settings ex = s; ex.exact = true; const Buf g3 = stream (e, x, sr, ex); check ("ボーカル抽出（書き出し用）", sdr (c, x, (size_t) sr / 2), sdr (c, g3, (size_t) sr / 2), 12);
            }
           #endif
            s.wind = s.reverb = 1; const Buf z = stream (e, x, sr, s); check ("全部", sdr (c, x, (size_t) sr / 2), sdr (c, z, (size_t) sr / 2), 8);
        }
        // 無音はそのまま・オフのときは素通し
        const Buf q = stream (e, Buf (n / 2, 0.0f), sr, [] { Settings s; s.wind = s.reverb = 1; return s; }()); float mx = 0; for (float v : q) mx = std::max (mx, std::abs (v));
        const Buf p = stream (e, c, sr, {}); bool same = true; for (size_t i = 0; i < n; ++i) same = same && p[i] == c[i];
        if (mx > 1e-6 || ! same) { ++bad; std::puts ("NG 無音・素通し"); }
        if (! e.error().empty()) { ++bad; std::printf ("NG %s\n", e.error().c_str()); }
    }
    std::printf ("NG %d\n", bad);
    return bad ? 1 : 0;
}
