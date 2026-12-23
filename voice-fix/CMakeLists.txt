cmake_minimum_required(VERSION 3.22)
set(CMAKE_OSX_DEPLOYMENT_TARGET "13.3" CACHE STRING "")
if(NOT VOICEFIX_VERSION)
  set(VOICEFIX_VERSION "1.0.0")
endif()
project(VoiceFIX VERSION ${VOICEFIX_VERSION} LANGUAGES C CXX)
set(CMAKE_CXX_STANDARD 17)

include(FetchContent)
FetchContent_Declare(juce URL https://github.com/juce-framework/JUCE/archive/refs/tags/8.0.4.tar.gz)
FetchContent_MakeAvailable(juce)

set(FORMATS AU)
if(NOT APPLE)
  set(FORMATS VST3)
endif()
juce_add_plugin(VoiceFIX
  PRODUCT_NAME "Voice FIX"
  COMPANY_NAME "Yuito Nomura"
  BUNDLE_ID jp.yuito.voicefix
  PLUGIN_MANUFACTURER_CODE Ynmr
  PLUGIN_CODE Vfix
  AU_MAIN_TYPE kAudioUnitType_Effect
  FORMATS ${FORMATS})
target_sources(VoiceFIX PRIVATE src/Plugin.cpp)
target_compile_definitions(VoiceFIX PUBLIC JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JUCE_VST3_CAN_REPLACE_VST2=0)
target_link_libraries(VoiceFIX PRIVATE juce::juce_audio_utils PUBLIC juce::juce_recommended_config_flags)

# 画面の見た目を画像にする確認用
juce_add_console_app(Snapshot)
target_sources(Snapshot PRIVATE test/snapshot.cpp src/Plugin.cpp)
target_compile_definitions(Snapshot PRIVATE JUCE_MODAL_LOOPS_PERMITTED=1 JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JucePlugin_Name="Voice FIX" JucePlugin_VersionString="${VOICEFIX_VERSION}")
target_link_libraries(Snapshot PRIVATE juce::juce_audio_utils)

# 部品（tools/fetch.sh で取得）
file(GLOB ORT_LIB "${CMAKE_CURRENT_SOURCE_DIR}/third_party/ort/lib/libonnxruntime.dylib" "${CMAKE_CURRENT_SOURCE_DIR}/third_party/ort/lib/libonnxruntime.so")
foreach(t VoiceFIX Snapshot)
  target_include_directories(${t} PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/third_party/ort/include")
  target_link_libraries(${t} PRIVATE "${ORT_LIB}")
endforeach()
