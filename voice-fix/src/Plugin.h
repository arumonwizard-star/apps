#pragma once
#include <juce_audio_utils/juce_audio_utils.h>
#include "DeclipCore.h"
#include "VoiceCore.h"

// 波形表示に送る 1 区切り分
struct Column { float inLo = 0, inHi = 0, outLo = 0, outHi = 0; bool clipped = false; };

class VoiceFix : public juce::AudioProcessor, private juce::AudioProcessorValueTreeState::Listener, private juce::AsyncUpdater {
public:
    VoiceFix();
    ~VoiceFix() override;
    void prepareToPlay (double sampleRate, int) override;
    void releaseResources() override {}
    void reset() override;
    void setNonRealtime (bool offline) noexcept override;
    bool isBusesLayoutSupported (const BusesLayout& l) const override;
    void processBlock (juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    void processBlockBypassed (juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }
    const juce::String getName() const override { return "Voice FIX"; }
    bool acceptsMidi() const override { return false; }
    bool producesMidi() const override { return false; }
    double getTailLengthSeconds() const override { return 0; }
    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram (int) override {}
    const juce::String getProgramName (int) override { return {}; }
    void changeProgramName (int, const juce::String&) override {}
    void getStateInformation (juce::MemoryBlock&) override;
    void setStateInformation (const void*, int) override;

    juce::AudioProcessorValueTreeState state;
    juce::AbstractFifo fifo { 2048 };
    std::array<Column, 2048> columns;
    std::atomic<double> columnsPerSecond { 200.0 };
    voice::Engine engine;

private:
    struct Past { float raw[2] {}, orig[2] {}; bool clipped = false; };
    void parameterChanged (const juce::String&, float) override { triggerAsyncUpdate(); }
    void handleAsyncUpdate() override;
    void arrange();
    voice::Settings settings() const;
    float value (const char* id) const { return state.getRawParameterValue (id)->load(); }

    std::array<declip::Channel, 2> ch;
    std::vector<Past> past;          // 遅れを揃えるための記録
    size_t pastPos = 0;
    int engineLatency = 0, columnSize = 240, columnCount = 0, channels = 2;
    double rate = 0;
    Column cur;
};
