#pragma once
#include <juce_audio_utils/juce_audio_utils.h>
#include "DeclipCore.h"

// 波形表示に送る 1 区切り分
struct Column { float inLo = 0, inHi = 0, outLo = 0, outHi = 0; bool clipped = false; };

class Declipper : public juce::AudioProcessor {
public:
    Declipper();
    void prepareToPlay (double sampleRate, int) override;
    void releaseResources() override {}
    void reset() override { for (auto& c : ch) c.reset(); }
    bool isBusesLayoutSupported (const BusesLayout& l) const override;
    void processBlock (juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    void processBlockBypassed (juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }
    const juce::String getName() const override { return "Declipper"; }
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

private:
    std::array<declip::Channel, 2> ch;
    std::array<std::vector<float>, 2> bypassLine;
    int bypassPos = 0, columnSize = 240, columnCount = 0;
    Column cur;
};
