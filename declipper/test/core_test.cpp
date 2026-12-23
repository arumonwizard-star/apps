// 修復エンジンの確認：割れた音を作り、元の音にどれだけ近づくかを数値で見る
#include "../src/DeclipCore.h"
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <random>
using namespace declip;

static std::vector<float> make (int kind, int n, double sr) {
    std::vector<float> v ((size_t) n); std::mt19937 r (1); std::normal_distribution<float> g (0, 1);
    double ph = 0; float peak = 0;
    for (int i = 0; i < n; ++i) {
        double t = i / sr; float s = 0;
        if (kind == 0) { s = (float) std::sin (2 * M_PI * 220 * t); }
        else { // 声に似た音（揺れる基本音＋倍音＋少しの雑音、強弱あり）
            double f0 = 160 + 30 * std::sin (2 * M_PI * 1.3 * t) + (kind == 2 ? 200 : 0);
            ph += 2 * M_PI * f0 / sr;
            for (int h = 1; h <= 25; ++h) s += (float) (std::sin (ph * h) / (h * (1 + std::pow ((h * f0 - 700) / 900.0, 2))));
            s *= (float) (0.6 + 0.4 * std::sin (2 * M_PI * 2.1 * t)); s += 0.003f * g (r);
        }
        v[(size_t) i] = s; peak = std::max (peak, std::abs (s));
    }
    for (auto& s : v) s *= 0.9f / peak;
    return v;
}

static double sdr (const std::vector<float>& a, const std::vector<float>& b, int lag, int from, const std::vector<float>& c, float th) {
    double s = 0, e = 0;
    for (int i = from; i + lag < (int) b.size(); ++i) {
        if (std::abs (c[(size_t) i]) < th * 0.999f) continue;
        s += (double) a[(size_t) i] * a[(size_t) i]; const double d = a[(size_t) i] - b[(size_t) (i + lag)]; e += d * d;
    }
    return 10 * std::log10 (s / std::max (e, 1e-20));
}

int main() {
    const double sr = 48000; const int n = 48000 * 4; int fail = 0;
    const char* names[] = { "正弦波", "低い声", "高い声" };
    for (int kind = 0; kind < 3; ++kind)
        for (float th : { 0.63f, 0.4f })
            for (int q = 0; q < 3; ++q) {
                auto clean = make (kind, n, sr); auto clip = clean;
                for (auto& s : clip) s = std::max (-th, std::min (th, s));
                Channel ch; ch.prepare (sr); Params p; p.quality = q;
                std::vector<float> out; out.reserve (clip.size());
                const auto t0 = std::chrono::steady_clock::now();
                for (float s : clip) out.push_back (ch.process (s, p));
                const double sec = std::chrono::duration<double> (std::chrono::steady_clock::now() - t0).count();
                const double before = sdr (clean, clip, 0, 8000, clip, th);
                std::vector<float> shifted (out.begin() + ch.latency(), out.end());
                const double after = sdr (clean, shifted, 0, 8000, clip, th);
                double relErr = 0; // 割れていない所は元のまま
                for (int i = 8000; i < (int) shifted.size(); ++i)
                    if (std::abs (clip[(size_t) i]) < th * 0.98f) relErr = std::max (relErr, (double) std::abs (shifted[(size_t) i] - clip[(size_t) i]));
                printf ("%s 割れ %.2f 品質%d : 割れた所 %.1f dB -> %.1f dB  改善 %+.1f  速度 %.1f倍  他の誤差 %g\n", names[kind], th, q, before, after, after - before, 4.0 / sec, relErr);
                if (after - before < 1.5 || relErr > 1e-6) ++fail;
            }
    // 割れのない音には手を付けない
    auto clean = make (1, n, sr); Channel ch; ch.prepare (sr); Params p; double m = 0;
    for (int i = 0; i < n; ++i) { float o = ch.process (clean[(size_t) i], p); if (i >= ch.latency()) m = std::max (m, (double) std::abs (o - clean[(size_t) (i - ch.latency())])); }
    // 強弱のある低い正弦波を割れと間違えない
    for (double f : { 50.0, 180.0 }) {
        Channel c; c.prepare (sr); int hit = 0;
        for (int i = 0; i < n; ++i) { bool cl = false; c.process ((float) ((0.5 + 0.4 * std::sin (6.0 * i / sr)) * std::sin (2 * M_PI * f * i / sr)), p, nullptr, &cl); hit += cl; }
        printf ("%.0f Hz 誤検出 %d\n", f, hit); if (hit > n / 1000) ++fail;
    }
    printf ("割れのない音の変化 %g\nNG %d\n", m, fail);
    return fail || m > 1e-6 ? 1 : 0;
}
