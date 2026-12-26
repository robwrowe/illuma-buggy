#pragma once

#include "Types.h"
#include <ArduinoJson.h>

void loadMbMappingDefaults();
void loadMbMappingFromJson();
void applyMbMappingJson(JsonObject root);
/** True when the gradient map has colours or a WLED palette for this id. */
bool lookupMbGradient(uint8_t id, int16_t& pal, uint8_t colors[3][3], uint8_t& count);
void parseSegMapArray(JsonArray arr, MbSegMap& out);
void loadMbLayoutsFromJson();
int mbSegKeyIndex(const char* key);
MbSegMap& activeMbSegMap(int keyIdx);
