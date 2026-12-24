// GPU での動かし方ごとに、速さと CPU との差を比べる（Mac 専用）  使い方: accel_bench third_party/models/vocal.onnx
#include "../src/VoiceCore.h"
#include <cstdio>
using namespace voice;
int main (int, char** argv) {
    constexpr int B = VocalModel::bins, F = VocalModel::frames, L = VocalModel::length;
    Buf w ((size_t) L); double ph = 0; unsigned s = 1;
    for (int i = 0; i < L; ++i) {
        const double t = i / 44100.0; double q = 0; ph += 2 * pi * (190 + 25 * std::sin (2 * pi * 1.7 * t)) / 44100;
        for (int h = 1; h < 25; ++h) q += std::sin (ph * h) / h;
        for (double f : { 220.0, 330.0, 440.0 }) q += 0.7 * std::sin (2 * pi * f * t) * std::exp (-std::fmod (t, 0.5) * 4);
        s = s * 1664525u + 1013904223u; w[(size_t) i] = (float) (q * 0.15 + ((double) (s >> 8) / 8388608.0 - 1.0) * 0.01);
    }
    Stft st (7680, 1024); Spec sp; st.analyse (w, sp, F);
    Buf x ((size_t) 4 * B * F, 0.0f), ref;
    for (int t = 0; t < F; ++t) for (int f = 3; f < B; ++f) for (int c = 0; c < 4; ++c) x[((size_t) c * B + (size_t) f) * F + (size_t) t] = c % 2 ? sp.row (t)[f].imag() : sp.row (t)[f].real();
    auto wave = [&] (const float* y) { std::fill (sp.d.begin(), sp.d.end(), cf()); for (int t = 0; t < F; ++t) for (int f = 0; f < B; ++f) sp.row (t)[f] = { y[(size_t) f * F + (size_t) t], y[((size_t) B + (size_t) f) * F + (size_t) t] }; Buf o; st.synthesise (sp, o, L); return o; };
    auto test = [&] (const char* name, std::unordered_map<std::string, std::string> o) {
        try {
            auto so = cpuOptions();
            if (o.count ("threads")) { so.SetIntraOpNumThreads (std::stoi (o["threads"])); so.AddConfigEntry ("session.intra_op.allow_spinning", o["spin"].c_str()); o.clear(); }
            if (! o.empty()) so.AppendExecutionProvider ("CoreML", o);
            const auto a = std::chrono::steady_clock::now(); Net n (argv[1], so); const auto b = std::chrono::steady_clock::now();
            auto in = tensor (x, { 1, 4, B, F }); n.run ({ { n.in[0], &in } });
            const auto c = std::chrono::steady_clock::now(); auto r = n.run ({ { n.in[0], &in } }); const auto d = std::chrono::steady_clock::now();
            const Buf y = wave (r.at (n.out[0]).GetTensorData<float>()); if (ref.empty()) ref = y;
            double e = 0, p = 0, q = 0; for (int i = 0; i < L; ++i) { e += (y[(size_t) i] - ref[(size_t) i]) * (y[(size_t) i] - ref[(size_t) i]); p += w[(size_t) i] * w[(size_t) i]; q += ref[(size_t) i] * ref[(size_t) i]; }
            auto sec = [] (auto k) { return std::chrono::duration<double> (k).count(); };
            std::printf ("BENCH %-28s 準備 %.1f 秒  1窓 %.2f 秒  差 入力比 %.1f dB 出力比 %.1f dB\n", name, sec (b - a), sec (d - c), 10 * std::log10 (e / p + 1e-20), 10 * std::log10 (e / q + 1e-20));
        } catch (const std::exception& e) { std::printf ("BENCH %s 不可 %s\n", name, e.what()); }
        std::fflush (stdout);
    };
    std::printf ("BENCH 版 %s  コア %u\n", Ort::GetVersionString().c_str(), std::thread::hardware_concurrency());
    test ("CPU", {});
    for (const char* n : { "1", "3" }) for (const char* sp : { "0", "1" }) test ((std::string ("CPU 並列") + n + " 待機" + sp).c_str(), { { "threads", n }, { "spin", sp } });
    for (const char* f : { "MLProgram", "NeuralNetwork" }) for (const char* u : { "CPUAndGPU", "ALL", "CPUOnly" })
        test ((std::string (f) + " " + u).c_str(), { { "ModelFormat", f }, { "MLComputeUnits", u }, { "RequireStaticInputShapes", "1" } });
}
