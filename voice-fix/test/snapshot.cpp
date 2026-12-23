// 画面を画像にする（確認用）  使い方: Snapshot out.png
#include "../src/Editor.h"
#include <cstdio>
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter();

int main (int argc, char** argv) {
    juce::ScopedJuceInitialiser_GUI gui;
    std::unique_ptr<juce::AudioProcessor> p (createPluginFilter());
    auto& d = static_cast<VoiceFix&> (*p);
    d.setPlayConfigDetails (2, 2, 48000, 512);
    d.prepareToPlay (48000, 512);
    if (argc > 2) for (auto* id : { "wind", "reverb" }) d.state.getParameter (id)->setValueNotifyingHost (0.7f);
    juce::MessageManager::getInstance()->runDispatchLoopUntil (300);
    std::unique_ptr<juce::AudioProcessorEditor> e (d.createEditor());
    auto* scope = dynamic_cast<ui::Scope*> (e->getChildComponent (0));
    juce::AudioBuffer<float> b (2, 512); juce::MidiBuffer m; double t = 0;
    for (int n = 0; n < 300; ++n) {
        for (int i = 0; i < 512; ++i, t += 1.0 / 48000) {
            const double env = 0.55 + 0.45 * std::sin (6.0 * t);
            const float s = (float) juce::jlimit (-0.55, 0.55, env * (0.7 * std::sin (2 * 3.14159265 * 180 * t) + 0.25 * std::sin (2 * 3.14159265 * 470 * t)));
            b.setSample (0, i, s); b.setSample (1, i, s);
        }
        d.processBlock (b, m);
        juce::Thread::sleep (2); scope->tick();
    }
    for (int i = 0; i < 200; ++i) { juce::Thread::sleep (10); scope->tick(); }
    juce::File out (juce::String::fromUTF8 (argv[1]));
    out.deleteFile();
    juce::FileOutputStream os (out);
    juce::PNGImageFormat().writeImageToStream (e->createComponentSnapshot (e->getLocalBounds(), true, 2.0f), os);
    os.flush();
    // 遅れの申告が合っているか：短い音を入れて出てくる位置を見る
    for (int pass = 0; pass < 2; ++pass) {
        d.state.getParameter ("gain")->setValueNotifyingHost (d.state.getParameter ("gain")->convertTo0to1 (0));
        d.reset(); int at = -1; float best = 0, by = 0; const int L = d.getLatencySamples(); int seen = 0;
        for (int k = 0; k * 512 < L + 48000; ++k) {
            b.clear(); if (k == 20) { b.setSample (0, 0, 0.5f); b.setSample (1, 0, 0.5f); }
            if (pass == 0) d.processBlock (b, m); else d.processBlockBypassed (b, m);
            for (int i = 0; i < 512; ++i, ++seen) if (std::abs (b.getSample (0, i)) > best) { best = std::abs (b.getSample (0, i)); at = seen; }
        }
        juce::ignoreUnused (by);
        std::printf ("%s 遅れ 申告 %d 実測 %d 高さ %.3f\n", pass == 0 ? "処理" : "バイパス", L, at - 20 * 512, best);
    }
    return 0;
}
