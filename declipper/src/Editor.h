// 画面：上に波形、下につまみ
#pragma once
#include "Plugin.h"

namespace ui {
inline juce::String ja (const char* s) { return juce::String::fromUTF8 (s); }
const juce::Colour back (0xff121317), panel (0xff1b1d23), text (0xffe9eaee), dim (0xff8b8f9a),
                   accent (0xff4fd1c5), clip (0xffff5d5d), wave (0xff5a5f6e);

// 全角の数字や記号でも受け付ける
inline double parseNumber (const juce::String& s) {
    juce::String r;
    for (auto p = s.getCharPointer(); ! p.isEmpty();) {
        auto c = p.getAndAdvance();
        if (c >= 0xff10 && c <= 0xff19) c = '0' + (c - 0xff10);
        else if (c == 0xff0e || c == 0x3002) c = '.';
        else if (c == 0xff0d || c == 0x2212 || c == 0x30fc || c == 0x2015 || c == 0x2010) c = '-';
        if ((c >= '0' && c <= '9') || c == '.' || c == '-') r << juce::String::charToString (c);
    }
    return r.getDoubleValue();
}

struct Look : juce::LookAndFeel_V4 {
    Look() {
       #if JUCE_MAC
        setDefaultSansSerifTypefaceName ("Hiragino Sans");
       #endif
        setColour (juce::Slider::textBoxTextColourId, text);
        setColour (juce::Slider::textBoxOutlineColourId, juce::Colours::transparentBlack);
        setColour (juce::Label::textColourId, text);
        setColour (juce::ComboBox::backgroundColourId, panel);
        setColour (juce::ComboBox::textColourId, text);
        setColour (juce::ComboBox::arrowColourId, dim);
        setColour (juce::ComboBox::outlineColourId, juce::Colour (0xff30333c));
        setColour (juce::PopupMenu::backgroundColourId, panel);
        setColour (juce::PopupMenu::textColourId, text);
        setColour (juce::PopupMenu::highlightedBackgroundColourId, juce::Colour (0xff2c3039));
        setColour (juce::TextEditor::textColourId, text);
        setColour (juce::CaretComponent::caretColourId, accent);
    }
    void drawRotarySlider (juce::Graphics& g, int x, int y, int w, int h, float pos, float a0, float a1, juce::Slider&) override {
        const float r = (float) juce::jmin (w, h) * 0.5f - 4.0f, cx = (float) x + (float) w * 0.5f, cy = (float) y + (float) h * 0.5f;
        const float a = a0 + pos * (a1 - a0);
        juce::Path bg, fg;
        bg.addCentredArc (cx, cy, r, r, 0, a0, a1, true);
        fg.addCentredArc (cx, cy, r, r, 0, a0, a, true);
        const juce::PathStrokeType stroke (4.0f, juce::PathStrokeType::curved, juce::PathStrokeType::rounded);
        g.setColour (juce::Colour (0xff30333c)); g.strokePath (bg, stroke);
        g.setColour (accent); g.strokePath (fg, stroke);
        g.setColour (panel); g.fillEllipse (cx - r + 8, cy - r + 8, (r - 8) * 2, (r - 8) * 2);
        g.setColour (text);
        g.drawLine (cx + std::sin (a) * (r - 20), cy - std::cos (a) * (r - 20), cx + std::sin (a) * (r - 10), cy - std::cos (a) * (r - 10), 3.0f);
    }
};

// つまみ：区切りの良い値に吸い付く
struct Knob : juce::Slider {
    std::vector<double> snaps;
    double snapRange = 0;
    Knob() : juce::Slider (juce::Slider::RotaryHorizontalVerticalDrag, juce::Slider::TextBoxBelow) {
        setTextBoxStyle (juce::Slider::TextBoxBelow, false, 90, 22);
        setColour (juce::Slider::textBoxOutlineColourId, juce::Colours::transparentBlack);
        setWantsKeyboardFocus (false);
    }
    double snapValue (double v, DragMode mode) override {
        if (mode != notDragging)
            for (double s : snaps) if (std::abs (v - s) <= snapRange) return s;
        return v;
    }
};

// 波形。灰色＝入力、色付き＝修復後、赤＝割れた所。点線は検出レベル（手で動かせる）
class Scope : public juce::Component {
public:
    explicit Scope (Declipper& d) : proc (d), vblank (this, [this] { tick(); }) {}

    void paint (juce::Graphics& g) override {
        const auto r = getLocalBounds().toFloat();
        g.setColour (panel); g.fillRoundedRectangle (r, 8.0f);
        g.saveState(); g.reduceClipRegion (getLocalBounds().reduced (2));
        const float mid = r.getCentreY(), half = r.getHeight() * 0.5f - 8.0f;
        const float step = r.getWidth() / (float) (shown - 2);
        auto yOf = [&] (float v) { return mid - juce::jlimit (-1.2f, 1.2f, v) / 1.2f * half; };
        auto area = [&] (bool output) {
            juce::Path p;
            auto pt = [&] (int i, bool top) {
                const auto& c = history[(size_t) ((head + i) % size)];
                const float v = output ? (top ? c.outHi : c.outLo) : (top ? c.inHi : c.inLo);
                return juce::Point<float> (r.getX() + ((float) i - phase) * step, yOf (v) + (top ? -0.5f : 0.5f));
            };
            const int from = size - shown;
            auto at = [&] (int i, bool top) { auto q = pt (i, top); q.x -= (float) from * step; return q; };
            p.startNewSubPath (at (from, true));
            for (int i = from + 1; i < size; ++i) {   // 点の間は曲線でつなぐ
                const auto a = at (i - 1, true), b = at (i, true);
                p.quadraticTo (a, (a + b) * 0.5f);
            }
            p.lineTo (at (size - 1, false));
            for (int i = size - 2; i >= from; --i) {
                const auto a = at (i + 1, false), b = at (i, false);
                p.quadraticTo (a, (a + b) * 0.5f);
            }
            p.closeSubPath();
            return p;
        };
        g.setColour (accent.withAlpha (0.85f)); g.fillPath (area (true));
        g.setColour (wave); g.fillPath (area (false));
        g.setColour (clip);
        for (int i = size - shown; i < size; ++i) {
            const auto& c = history[(size_t) ((head + i) % size)];
            if (c.clipped) g.fillRect (r.getX() + ((float) (i - (size - shown)) - phase) * step, r.getBottom() - 7.0f, step + 0.5f, 3.0f);
        }
        if (manual()) {
            const float lv = juce::Decibels::decibelsToGain (value ("level"));
            const float dash[] = { 6.0f, 4.0f };
            g.setColour (text.withAlpha (0.7f));
            for (float s : { 1.0f, -1.0f }) g.drawDashedLine ({ r.getX(), yOf (lv * s), r.getRight(), yOf (lv * s) }, dash, 2, 1.0f);
        }
        g.restoreState();
    }
    void mouseDown (const juce::MouseEvent& e) override {
        auto* mode = proc.state.getParameter ("mode");
        mode->beginChangeGesture(); mode->setValueNotifyingHost (1.0f); mode->endChangeGesture();
        proc.state.getParameter ("level")->beginChangeGesture();
        mouseDrag (e);
    }
    void mouseDrag (const juce::MouseEvent& e) override {
        const float half = (float) getHeight() * 0.5f - 8.0f;
        const float amp = std::abs ((float) getHeight() * 0.5f - e.position.y) / half * 1.2f;
        float db = juce::Decibels::gainToDecibels (amp, -30.0f);
        db = juce::jlimit (-30.0f, 0.0f, db);
        for (float s : { 0.0f, -6.0f, -12.0f }) if (std::abs (db - s) < 0.4f) db = s;
        auto* p = proc.state.getParameter ("level");
        p->setValueNotifyingHost (p->convertTo0to1 (db));
    }
    void mouseUp (const juce::MouseEvent&) override { proc.state.getParameter ("level")->endChangeGesture(); }

    void tick() {
        const double now = juce::Time::getMillisecondCounterHiRes() * 0.001;
        const double dt = juce::jlimit (0.0, 0.1, now - last); last = now;
        const int ready = proc.fifo.getNumReady();
        // 届いた分を一定の速さで流す（音の区切りごとのまとまりでカクつかないように）
        const double extra = juce::jmax (0, ready - 40) * 4.0;
        phase += (float) (dt * (proc.columnsPerSecond.load() + extra));
        int take = juce::jmin ((int) phase, ready);
        phase = juce::jmin (phase - (float) take, 1.0f);
        if (take > 0) {
            const auto rd = proc.fifo.read (take);
            rd.forEach ([this] (int i) { history[(size_t) head] = proc.columns[(size_t) i]; head = (head + 1) % size; });
        }
        repaint();
    }

private:
    float value (const char* id) const { return proc.state.getRawParameterValue (id)->load(); }
    bool manual() const { return value ("mode") > 0.5f; }
    static constexpr int size = 600, shown = 560;
    Declipper& proc;
    std::array<Column, size> history {};
    int head = 0;
    float phase = 0;
    double last = 0;
    juce::VBlankAttachment vblank;
};
} // namespace ui

class Editor : public juce::AudioProcessorEditor {
public:
    explicit Editor (Declipper& d) : AudioProcessorEditor (d), proc (d), scope (d) {
        setLookAndFeel (&look);
        addAndMakeVisible (scope);
        const char* ids[]   = { "level", "tol", "amount", "gain" };
        const char* names[] = { "検出レベル", "許容幅", "強度", "出力" };
        const char* units[] = { " dB", " dB", " %", " dB" };
        for (int i = 0; i < 4; ++i) {
            auto& k = knobs[(size_t) i];
            addAndMakeVisible (k);
            attach[(size_t) i] = std::make_unique<juce::AudioProcessorValueTreeState::SliderAttachment> (d.state, ids[i], k);
            const juce::String unit (units[i]);
            const int digits = i == 2 ? 0 : i == 1 ? 2 : 1;
            k.valueFromTextFunction = [] (const juce::String& s) { return ui::parseNumber (s); };
            k.textFromValueFunction = [unit, digits] (double v) { return juce::String (v, digits).trimCharactersAtStart (" ") + unit; };
            k.updateText();
            k.setDoubleClickReturnValue (true, (double) d.state.getParameter (ids[i])->convertFrom0to1 (d.state.getParameter (ids[i])->getDefaultValue()));
            label (labels[(size_t) i], names[i]);
        }
        knobs[0].snaps = { 0, -6, -12 };  knobs[0].snapRange = 0.4;
        knobs[1].snaps = { 0.1, 1.0 };    knobs[1].snapRange = 0.04;
        knobs[2].snaps = { 50, 100 };     knobs[2].snapRange = 3;
        knobs[3].snaps = { 0, -3, -6 };   knobs[3].snapRange = 0.4;
        // 検出レベルを触ったら手動にする
        knobs[0].onDragStart = [this] { auto* m = proc.state.getParameter ("mode"); m->setValueNotifyingHost (1.0f); };

        choice (mode, modeAttach, "mode");
        choice (quality, qualityAttach, "quality");
        label (modeLabel, "検出");
        label (qualityLabel, "品質");
        label (version, "");
        version.setText ("v" JucePlugin_VersionString, juce::dontSendNotification);
        version.setColour (juce::Label::textColourId, ui::dim.withAlpha (0.6f));
        version.setFont (juce::FontOptions (11.0f));
        version.setJustificationType (juce::Justification::centredRight);
        setSize (720, 470);
    }
    ~Editor() override { setLookAndFeel (nullptr); }

    void paint (juce::Graphics& g) override { g.fillAll (ui::back); }
    void resized() override {
        scope.setBounds (16, 16, 688, 250);
        modeLabel.setBounds (24, 294, 110, 20);   mode.setBounds (24, 318, 110, 30);
        qualityLabel.setBounds (24, 364, 110, 20); quality.setBounds (24, 388, 110, 30);
        for (int i = 0; i < 4; ++i) {
            const int x = 176 + i * 132;
            labels[(size_t) i].setBounds (x, 290, 120, 20);
            knobs[(size_t) i].setBounds (x, 314, 120, 122);
        }
        version.setBounds (getWidth() - 110, getHeight() - 22, 100, 16);
    }

private:
    void label (juce::Label& l, const char* t) {
        l.setText (ui::ja (t), juce::dontSendNotification);
        l.setJustificationType (juce::Justification::centred);
        l.setFont (juce::FontOptions (13.0f));
        l.setColour (juce::Label::textColourId, ui::dim);
        addAndMakeVisible (l);
    }
    void choice (juce::ComboBox& box, std::unique_ptr<juce::AudioProcessorValueTreeState::ComboBoxAttachment>& a, const char* id) {
        box.addItemList (static_cast<juce::AudioParameterChoice*> (proc.state.getParameter (id))->choices, 1);
        box.setJustificationType (juce::Justification::centred);
        box.setWantsKeyboardFocus (false);
        addAndMakeVisible (box);
        a = std::make_unique<juce::AudioProcessorValueTreeState::ComboBoxAttachment> (proc.state, id, box);
    }

    Declipper& proc;
    ui::Look look;
    ui::Scope scope;
    std::array<ui::Knob, 4> knobs;
    std::array<juce::Label, 4> labels;
    std::array<std::unique_ptr<juce::AudioProcessorValueTreeState::SliderAttachment>, 4> attach;
    juce::ComboBox mode, quality;
    std::unique_ptr<juce::AudioProcessorValueTreeState::ComboBoxAttachment> modeAttach, qualityAttach;
    juce::Label modeLabel, qualityLabel, version;
};
