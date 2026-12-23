#include "Plugin.h"
#include "Editor.h"

static juce::String ja (const char* s) { return juce::String::fromUTF8 (s); }

static juce::AudioProcessorValueTreeState::ParameterLayout layout() {
    using namespace juce;
    AudioProcessorValueTreeState::ParameterLayout p;
    p.add (std::make_unique<AudioParameterChoice> (ParameterID { "mode", 1 }, ja ("検出"), StringArray { ja ("自動"), ja ("手動") }, 0));
    p.add (std::make_unique<AudioParameterFloat> (ParameterID { "level", 1 }, ja ("検出レベル"), NormalisableRange<float> (-30.0f, 0.0f, 0.1f), -1.0f));
    p.add (std::make_unique<AudioParameterFloat> (ParameterID { "tol", 1 }, ja ("許容幅"), NormalisableRange<float> (0.0f, 3.0f, 0.01f, 0.5f), 0.1f));
    p.add (std::make_unique<AudioParameterFloat> (ParameterID { "amount", 1 }, ja ("強度"), NormalisableRange<float> (0.0f, 100.0f, 1.0f), 100.0f));
    p.add (std::make_unique<AudioParameterFloat> (ParameterID { "gain", 1 }, ja ("出力"), NormalisableRange<float> (-18.0f, 6.0f, 0.1f), -3.0f));
    p.add (std::make_unique<AudioParameterChoice> (ParameterID { "quality", 1 }, ja ("品質"), StringArray { ja ("軽量"), ja ("標準"), ja ("高品質") }, 1));
    return p;
}

Declipper::Declipper()
    : AudioProcessor (BusesProperties().withInput ("Input", juce::AudioChannelSet::stereo(), true)
                                       .withOutput ("Output", juce::AudioChannelSet::stereo(), true)),
      state (*this, nullptr, "Declipper", layout()) {}

bool Declipper::isBusesLayoutSupported (const BusesLayout& l) const {
    const auto out = l.getMainOutputChannelSet();
    return (out == juce::AudioChannelSet::mono() || out == juce::AudioChannelSet::stereo()) && out == l.getMainInputChannelSet();
}

void Declipper::prepareToPlay (double sampleRate, int) {
    for (auto& c : ch) c.prepare (sampleRate);
    for (auto& b : bypassLine) b.assign ((size_t) ch[0].latency(), 0.0f);
    bypassPos = 0; columnCount = 0; cur = {};
    columnSize = juce::jmax (1, (int) (sampleRate / 200.0));
    columnsPerSecond = sampleRate / columnSize;
    setLatencySamples (ch[0].latency());
}

void Declipper::processBlock (juce::AudioBuffer<float>& buf, juce::MidiBuffer&) {
    juce::ScopedNoDenormals noDenormals;
    auto value = [this] (const char* id) { return state.getRawParameterValue (id)->load(); };
    declip::Params p;
    p.autoLevel = value ("mode") < 0.5f;
    p.levelDb   = value ("level");
    p.tolDb     = value ("tol");
    p.amount    = value ("amount") / 100.0f;
    p.quality   = (int) value ("quality");
    const float gain = juce::Decibels::decibelsToGain (value ("gain"));

    const int n = buf.getNumSamples(), chans = juce::jmin (2, buf.getNumChannels());
    for (int i = 0; i < n; ++i) {
        for (int c = 0; c < chans; ++c) {
            float* d = buf.getWritePointer (c);
            float orig = 0; bool clipped = false;
            const float fixed = ch[(size_t) c].process (d[i], p, &orig, &clipped);
            bypassLine[(size_t) c][(size_t) bypassPos] = d[i];
            d[i] = fixed * gain;
            cur.inLo  = juce::jmin (cur.inLo, orig);   cur.inHi  = juce::jmax (cur.inHi, orig);
            cur.outLo = juce::jmin (cur.outLo, fixed); cur.outHi = juce::jmax (cur.outHi, fixed);
            cur.clipped = cur.clipped || clipped;
        }
        if (++bypassPos == (int) bypassLine[0].size()) bypassPos = 0;
        if (++columnCount >= columnSize) {
            const auto w = fifo.write (1);
            if (w.blockSize1 > 0) columns[(size_t) w.startIndex1] = cur;
            cur = {}; columnCount = 0;
        }
    }
}

// バイパス中も遅れを揃えて、切り替えで音がずれないようにする
void Declipper::processBlockBypassed (juce::AudioBuffer<float>& buf, juce::MidiBuffer&) {
    const int n = buf.getNumSamples(), chans = juce::jmin (2, buf.getNumChannels());
    for (int i = 0; i < n; ++i) {
        for (int c = 0; c < chans; ++c) {
            float* d = buf.getWritePointer (c);
            const float in = d[i];
            d[i] = bypassLine[(size_t) c][(size_t) bypassPos];
            bypassLine[(size_t) c][(size_t) bypassPos] = in;
        }
        if (++bypassPos == (int) bypassLine[0].size()) bypassPos = 0;
    }
}

void Declipper::getStateInformation (juce::MemoryBlock& dest) {
    if (auto xml = state.copyState().createXml()) copyXmlToBinary (*xml, dest);
}
void Declipper::setStateInformation (const void* data, int size) {
    if (auto xml = getXmlFromBinary (data, size))
        if (xml->hasTagName (state.state.getType())) state.replaceState (juce::ValueTree::fromXml (*xml));
}

juce::AudioProcessorEditor* Declipper::createEditor() { return new Editor (*this); }
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new Declipper(); }
