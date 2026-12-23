// 画面を画像にする（確認用）  使い方: Snapshot out.png
#include "../src/Editor.h"
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter();

int main (int, char** argv) {
    juce::ScopedJuceInitialiser_GUI gui;
    std::unique_ptr<juce::AudioProcessor> p (createPluginFilter());
    auto& d = static_cast<Declipper&> (*p);
    d.setPlayConfigDetails (2, 2, 48000, 512);
    d.prepareToPlay (48000, 512);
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
    return 0;
}
