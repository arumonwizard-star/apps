// Declipper の修復エンジン（外部部品なし）
//  割れた区間を 自己回帰モデル（前後の音から波形を予測する方法）で復元する。
//  計算は次の区切りまでの間に少しずつ進め、再生が途切れないようにする。
#pragma once
#include <algorithm>
#include <cmath>
#include <vector>

namespace declip {

struct Params {
    bool  autoLevel = true;
    float levelDb   = -1.0f;   // 手動の検出レベル
    float tolDb     = 0.1f;    // 許容幅
    float amount    = 1.0f;    // 強さ 0..1
    int   quality   = 1;       // 0=軽量 1=標準 2=高品質
};

// 割れの高さ（上下別）を、平らに張り付いた区間から見つける
class LevelDetector {
public:
    void reset() { posLv = negLv = 0; prev = 0; run = 0; }
    void push (float x) {
        const float a = std::abs (x);
        if (a > 0.05f && x * prev > 0 && std::abs (x - prev) <= a * 0.000004f) ++run; else run = 0;
        if (run >= 2) {
            float& lv = x > 0 ? posLv : negLv;
            if (a > lv || a < lv * 0.7f) lv = a;
        }
        prev = x;
        // 張り付きより大きい音が来たら、そのレベルは割れではなかった
        if (x > 0 && posLv > 0 && x > posLv * 1.01f) posLv = 0;
        if (x < 0 && negLv > 0 && a > negLv * 1.01f) negLv = 0;
    }
    float pos() const { return posLv > 0 ? posLv : negLv; }
    float neg() const { return negLv > 0 ? negLv : posLv; }
private:
    float posLv = 0, negLv = 0, prev = 0;
    int run = 0;
};

class Channel {
public:
    static constexpr int maxOrder = 100;

    void prepare (double sampleRate) {
        N = sampleRate > 100000 ? 8192 : sampleRate > 60000 ? 4096 : 2048;
        hop = N / 4;
        win.resize ((size_t) N);
        for (int i = 0; i < N; ++i) win[(size_t) i] = 0.5f - 0.5f * std::cos (2.0f * 3.14159265f * ((float) i + 0.5f) / (float) N);
        in.assign ((size_t) N, 0); ola.assign ((size_t) N, 0); outHop.assign ((size_t) hop, 0);
        dry.assign ((size_t) latency(), 0); flags.assign ((size_t) latency(), 0);
        y.assign ((size_t) N, 0); x.assign ((size_t) N, 0); clipped.assign ((size_t) N, 0);
        miss.assign ((size_t) N, 0); rhs.assign ((size_t) N, 0); first.assign ((size_t) N, 0);
        chol.assign ((size_t) N * (maxOrder + 1), 0);
        reset();
    }
    void reset() {
        for (auto* v : { &in, &ola, &outHop, &dry }) std::fill (v->begin(), v->end(), 0.0f);
        std::fill (flags.begin(), flags.end(), 0);
        std::fill (x.begin(), x.end(), 0.0);
        det.reset(); pos = 0; dryPos = 0; active = false; done = total = 0;
    }
    int latency() const { return N + hop; }

    // 1サンプル入れて、latency() だけ遅れた修復後の音を返す
    float process (float s, const Params& p, float* original = nullptr, bool* wasClipped = nullptr) {
        det.push (s);
        float tp = 0, tn = 0;
        if (p.autoLevel) { tp = det.pos(); tn = det.neg(); }
        else tp = tn = std::pow (10.0f, p.levelDb / 20.0f);
        const float tol = std::pow (10.0f, -p.tolDb / 20.0f);
        const signed char f = (tp > 0 && s >= tp * tol) ? 1 : (tn > 0 && s <= -tn * tol) ? -1 : 0;

        const float out  = outHop[(size_t) pos];
        const float orig = dry[(size_t) dryPos];
        const bool  cl   = flags[(size_t) dryPos] != 0;
        dry[(size_t) dryPos] = s; flags[(size_t) dryPos] = f;
        if (++dryPos == latency()) dryPos = 0;

        in[(size_t) (N - hop + pos)] = s;
        ++pos;
        if (active) {   // 区切りの 85% までで計算が終わる配分
            const int target = std::min (total, (int) ((long long) total * pos * 20 / (hop * 17)) + 1);
            while (active && done < target) step();
        }
        if (pos == hop) nextFrame();
        if (pos == 0) setQuality (p.quality);
        if (original != nullptr) *original = orig;
        if (wasClipped != nullptr) *wasClipped = cl;
        return cl ? orig + (out - orig) * p.amount : orig;
    }

private:
    static constexpr int rowsPerStep = 64;

    void nextFrame() {
        // 前の区切りの結果を重ね合わせる
        while (active) step();
        for (int i = 0; i < N; ++i) ola[(size_t) i] += (float) x[(size_t) i] * win[(size_t) i] * 0.5f;
        for (int i = 0; i < hop; ++i) outHop[(size_t) i] = ola[(size_t) i];
        std::copy (ola.begin() + hop, ola.end(), ola.begin());
        std::fill (ola.end() - hop, ola.end(), 0.0f);

        // 次の区切りを用意（割れの印は入力と同じ位置のもの）
        const int L = latency();
        K = 0; peak = 0;
        for (int i = 0; i < N; ++i) {
            const signed char f = flags[(size_t) ((dryPos - N + i + L) % L)];
            clipped[(size_t) i] = f;
            y[(size_t) i] = x[(size_t) i] = in[(size_t) i];
            peak = std::max (peak, std::abs (y[(size_t) i]));
            if (f != 0) miss[(size_t) K++] = i;
        }
        std::copy (in.begin() + hop, in.end(), in.begin());
        pos = 0;
    }

    // 次の区切りの計算を開始
    void setQuality (int q) {
        if (active || K == 0) return;
        order = q == 0 ? 32 : q == 1 ? 64 : maxOrder;
        iterations = 2;
        iter = 0; phase = 0; row = 0; done = 0;
        total = iterations * (2 + (K + rowsPerStep - 1) / rowsPerStep);
        active = true;
    }

    // 1回分の計算：予測の式 → 連立方程式を少しずつ分解 → 解いて割れた所に反映
    void step() {
        ++done;
        if (phase == 0)      { makeModel(); phase = 1; row = 0; }
        else if (phase == 1) { factor (row, std::min (K, row + rowsPerStep)); row += rowsPerStep; if (row >= K) phase = 2; }
        else                 { solve(); phase = 0; if (++iter >= iterations) { active = false; K = 0; } }
    }

    void makeModel() {
        const int P = order;
        double r[maxOrder + 1], a[maxOrder + 1], t[maxOrder + 1];
        for (int l = 0; l <= P; ++l) { double s = 0; for (int i = l; i < N; ++i) s += x[(size_t) i] * x[(size_t) (i - l)]; r[l] = s; a[l] = 0; }
        r[0] = r[0] * (1.0 + 1.0e-9) + 1.0e-12; a[0] = 1;
        double err = r[0];
        for (int i = 1; i <= P; ++i) {
            double acc = r[i];
            for (int j = 1; j < i; ++j) acc += a[j] * r[i - j];
            const double k = -acc / err;
            for (int j = 1; j < i; ++j) t[j] = a[j] + k * a[i - j];
            for (int j = 1; j < i; ++j) a[j] = t[j];
            a[i] = k;
            err = std::max (err * (1.0 - k * k), 1.0e-12);
        }
        for (int l = 0; l <= P; ++l) { double s = 0; for (int i = 0; i + l <= P; ++i) s += a[i] * a[i + l]; b[l] = s; }

        for (int i = 0; i < K; ++i) {
            const int at = miss[(size_t) i];
            double s = 0;
            for (int q = std::max (0, at - P); q <= std::min (N - 1, at + P); ++q)
                if (clipped[(size_t) q] == 0) s -= b[std::abs (q - at)] * x[(size_t) q];
            rhs[(size_t) i] = s;
            int j = i == 0 ? 0 : first[(size_t) (i - 1)];
            while (at - miss[(size_t) j] > P) ++j;
            first[(size_t) i] = j;
        }
    }

    double& L (int i, int j) { return chol[(size_t) i * (maxOrder + 1) + (size_t) (i - j)]; }

    void factor (int from, int to) {
        for (int i = from; i < to; ++i)
            for (int j = first[(size_t) i]; j <= i; ++j) {
                const int dist = miss[(size_t) i] - miss[(size_t) j];
                double s = dist <= order ? b[dist] : 0.0;
                if (i == j) s += b[0] * 1.0e-9;
                for (int k = first[(size_t) i]; k < j; ++k) s -= L (i, k) * L (j, k);
                if (i == j) L (i, i) = std::sqrt (std::max (s, 1.0e-12));
                else        L (i, j) = s / L (j, j);
            }
    }

    void solve() {
        for (int i = 0; i < K; ++i) {
            double s = rhs[(size_t) i];
            for (int k = first[(size_t) i]; k < i; ++k) s -= L (i, k) * rhs[(size_t) k];
            rhs[(size_t) i] = s / L (i, i);
        }
        for (int i = K - 1; i >= 0; --i) {
            double s = rhs[(size_t) i];
            for (int k = i + 1; k < K && first[(size_t) k] <= i; ++k) s -= L (k, i) * rhs[(size_t) k];
            rhs[(size_t) i] = s / L (i, i);
        }
        // 割れた所は「元の割れた値より外側」に限る
        for (int i = 0; i < K; ++i) {
            const size_t at = (size_t) miss[(size_t) i];
            double v = rhs[(size_t) i];
            v = clipped[at] > 0 ? std::max (v, y[at]) : std::min (v, y[at]);
            x[at] = std::max (-4.0 * peak, std::min (4.0 * peak, v));
        }
    }

    int N = 2048, hop = 512, pos = 0, dryPos = 0, K = 0, order = 64, iterations = 2, iter = 0, phase = 0, row = 0, done = 0, total = 0;
    bool active = false;
    double peak = 0, b[maxOrder + 1] = {};
    LevelDetector det;
    std::vector<float> win, in, ola, outHop, dry;
    std::vector<double> y, x, rhs, chol;
    std::vector<int> miss, first;
    std::vector<signed char> flags, clipped;
};

} // namespace declip
