cmake_minimum_required(VERSION 3.22)
set(CMAKE_OSX_DEPLOYMENT_TARGET "11.0" CACHE STRING "")
if(NOT DECLIPPER_VERSION)
  set(DECLIPPER_VERSION "1.0.0")
endif()
project(Declipper VERSION ${DECLIPPER_VERSION} LANGUAGES C CXX)
set(CMAKE_CXX_STANDARD 17)

include(FetchContent)
FetchContent_Declare(juce URL https://github.com/juce-framework/JUCE/archive/refs/tags/8.0.4.tar.gz)
FetchContent_MakeAvailable(juce)

set(FORMATS AU)
if(NOT APPLE)
  set(FORMATS VST3)
endif()
juce_add_plugin(Declipper
  PRODUCT_NAME "Declipper"
  COMPANY_NAME "Yuito Nomura"
  BUNDLE_ID jp.yuito.declipper
  PLUGIN_MANUFACTURER_CODE Ynmr
  PLUGIN_CODE Dclp
  AU_MAIN_TYPE kAudioUnitType_Effect
  FORMATS ${FORMATS})
target_sources(Declipper PRIVATE src/Plugin.cpp)
target_compile_definitions(Declipper PUBLIC JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JUCE_VST3_CAN_REPLACE_VST2=0)
target_link_libraries(Declipper PRIVATE juce::juce_audio_utils PUBLIC juce::juce_recommended_config_flags)

# 画面の見た目を画像にする確認用
juce_add_console_app(Snapshot)
target_sources(Snapshot PRIVATE test/snapshot.cpp src/Plugin.cpp)
target_compile_definitions(Snapshot PRIVATE JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JucePlugin_Name="Declipper" JucePlugin_VersionString="${DECLIPPER_VERSION}")
target_link_libraries(Snapshot PRIVATE juce::juce_audio_utils)
