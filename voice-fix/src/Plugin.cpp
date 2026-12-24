#include "Plugin.h"
#include "Editor.h"

static juce::String ja (const char* s) { return juce::String::fromUTF8 (s); }

static juce::AudioProcessorValueTreeState::ParameterLayout layout() {
    using namespace juce;
    AudioProcessorValueTreeState::ParameterLayout p;
    auto number = [&] (const char* id, const char* name, NormalisableRange<float> r, float def) {
        p.add (std::make_unique<AudioParameterFloat> (ParameterID { id, 1 }, ja (name), r, def));
    };
    const NormalisableRange<float> percent (0.0f, 100.0f, 1.0f);
    number ("amount", "音割れ", percent, 100.0f);
    p.add (std::make_unique<AudioParameterChoice> (ParameterID { "mode", 1 }, ja ("検出"), StringArray { ja ("自動"), ja ("手動") }, 0));
    p.add (std::make_unique<AudioParameterChoice> (ParameterID { "quality", 1 }, ja ("品質"), StringArray { ja ("軽量"), ja ("標準"), ja ("高品質") }, 1));
    number ("level", "検出レベル", { -30.0f, 0.0f, 0.1f }, -1.0f);
    number ("tol", "許容幅", { 0.0f, 3.0f, 0.01f, 0.5f }, 0.1f);
    number ("wind", "風切音", percent, 0.0f);
    number ("windTop", "上限周波数", { 200.0f, 8000.0f, 10.0f, 0.4f }, 2000.0f);
    number ("reverb", "Dereverb", percent, 0.0f);
    number ("reverbTime", "残響時間", { 0.1f, 2.0f, 0.01f, 0.5f }, 0.4f);
    number ("vocal", "ボーカル抽出", percent, 0.0f);
    number ("gain", "出力", { -18.0f, 6.0f, 0.1f }, -3.0f);
    return p;
}

static const char* const voiceIds[] = { "wind", "windTop", "reverb", "reverbTime", "vocal" };

// AI モデルはプラグインの中に入っている
static std::string modelFolder() {
    const auto exe = juce::File::getSpecialLocation (juce::File::currentExecutableFile);
    auto dir = exe.getParentDirectory().getSiblingFile ("Resources").getChildFile ("models");
    if (! dir.isDirectory()) dir = juce::File (juce::SystemStats::getEnvironmentVariable ("VOICEFIX_MODELS", {}));
    return dir.getFullPathName().toStdString();
}

VoiceFix::VoiceFix()
    : AudioProcessor (BusesProperties().withInput ("Input", juce::AudioChannelSet::stereo(), true)
                                       .withOutput ("Output", juce::AudioChannelSet::stereo(), true)),
      state (*this, nullptr, "VoiceFIX", layout()), engine (modelFolder()) {
    for (auto* id : voiceIds) state.addParameterListener (id, this);
}
VoiceFix::~VoiceFix() {
    for (auto* id : voiceIds) state.removeParameterListener (id, this);
    cancelPendingUpdate();
}

bool VoiceFix::isBusesLayoutSupported (const BusesLayout& l) const {
    const auto out = l.getMainOutputChannelSet();
    return (out == juce::AudioChannelSet::mono() || out == juce::AudioChannelSet::stereo()) && out == l.getMainInputChannelSet();
}

voice::Settings VoiceFix::settings() const {
    voice::Settings s;
    s.vocal = value ("vocal") / 100.0f; s.wind = value ("wind") / 100.0f; s.reverb = value ("reverb") / 100.0f;
    s.windTop = value ("windTop"); s.reverbSec = value ("reverbTime"); s.exact = isNonRealtime();
    return s;
}

// 使う機能に合わせて処理の形と遅れを決める（使わない機能の分は遅れない）
void VoiceFix::arrange() {
    const int before = engine.active() ? engine.latency() : 0;
    const bool was = engine.active();
    engine.configure (rate, channels, settings());
    engineLatency = engine.latency();
    const size_t total = (size_t) (ch[0].latency() + engineLatency);
    if (past.size() != total || was != engine.active() || before != engineLatency) { past.assign (total, {}); pastPos = 0; }
    setLatencySamples ((int) total);
}

void VoiceFix::handleAsyncUpdate() {
    if (rate <= 0) return;
    const auto s = settings();
    const bool heavy = s.vocal > 0, wasHeavy = engine.usesVocal();
    if (s.any() == engine.active() && heavy == wasHeavy) { engine.settings (s); return; }
    suspendProcessing (true);
    { const juce::ScopedLock lock (getCallbackLock()); arrange(); }
    suspendProcessing (false);
}

void VoiceFix::prepareToPlay (double sampleRate, int) {
    rate = sampleRate; channels = juce::jlimit (1, 2, getTotalNumOutputChannels());
    for (auto& c : ch) c.prepare (sampleRate);
    columnCount = 0; cur = {};
    columnSize = juce::jmax (1, (int) (sampleRate / 200.0));
    columnsPerSecond = sampleRate / columnSize;
    past.clear();
    arrange();
    engine.reset();
}

void VoiceFix::setNonRealtime (bool offline) noexcept {
    AudioProcessor::setNonRealtime (offline);
    engine.settings (settings());
}

void VoiceFix::reset() {
    for (auto& c : ch) c.reset();
    engine.reset();
    std::fill (past.begin(), past.end(), Past {}); pastPos = 0;
}

void VoiceFix::processBlock (juce::AudioBuffer<float>& buf, juce::MidiBuffer&) {
    juce::ScopedNoDenormals noDenormals;
    declip::Params p;
    p.autoLevel = value ("mode") < 0.5f;
    p.levelDb   = value ("level");
    p.tolDb     = value ("tol");
    p.amount    = value ("amount") / 100.0f;
    p.quality   = (int) value ("quality");
    const float gain = juce::Decibels::decibelsToGain (value ("gain"));
    const bool voiceOn = engine.active();

    const int n = buf.getNumSamples(), chans = juce::jmin (channels, buf.getNumChannels());
    const size_t size = past.size();
    for (int i = 0; i < n; ++i) {
        // orig は割れ修復の分だけ遅れて出てくるので、残りの遅れの分だけ先に置く
        auto& ahead = past[(pastPos + (size_t) engineLatency) % size];
        float frame[2] {}, orig[2] {}; bool any = false;
        for (int c = 0; c < chans; ++c) {
            bool clipped = false;
            frame[c] = ch[(size_t) c].process (buf.getSample (c, i), p, &orig[c], &clipped);
            any = any || (clipped && p.amount > 0);
        }
        if (voiceOn) engine.process (frame);
        for (int c = 0; c < 2; ++c) ahead.orig[c] = orig[c];
        ahead.clipped = any;
        auto& now = past[pastPos];
        for (int c = 0; c < chans; ++c) {
            now.raw[c] = buf.getSample (c, i);
            cur.inLo  = juce::jmin (cur.inLo, now.orig[c]);  cur.inHi  = juce::jmax (cur.inHi, now.orig[c]);
            cur.outLo = juce::jmin (cur.outLo, frame[c]);    cur.outHi = juce::jmax (cur.outHi, frame[c]);
            buf.setSample (c, i, frame[c] * gain);
        }
        cur.clipped = cur.clipped || now.clipped;
        if (++pastPos == size) pastPos = 0;
        if (++columnCount >= columnSize) {
            const auto w = fifo.write (1);
            if (w.blockSize1 > 0) columns[(size_t) w.startIndex1] = cur;
            cur = {}; columnCount = 0;
        }
    }
}

// バイパス中も遅れを揃えて、切り替えで音がずれないようにする
void VoiceFix::processBlockBypassed (juce::AudioBuffer<float>& buf, juce::MidiBuffer&) {
    const int n = buf.getNumSamples(), chans = juce::jmin (channels, buf.getNumChannels());
    for (int i = 0; i < n; ++i) {
        for (int c = 0; c < chans; ++c) {
            const float in = buf.getSample (c, i);
            buf.setSample (c, i, past[pastPos].raw[c]);
            past[pastPos].raw[c] = in;
        }
        if (++pastPos == past.size()) pastPos = 0;
    }
}

void VoiceFix::getStateInformation (juce::MemoryBlock& dest) {
    if (auto xml = state.copyState().createXml()) copyXmlToBinary (*xml, dest);
}
void VoiceFix::setStateInformation (const void* data, int size) {
    if (auto xml = getXmlFromBinary (data, size))
        if (xml->hasTagName (state.state.getType())) state.replaceState (juce::ValueTree::fromXml (*xml));
}

juce::AudioProcessorEditor* VoiceFix::createEditor() { return new Editor (*this); }
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new VoiceFix(); }
