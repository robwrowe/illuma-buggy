#pragma once

#include <ArduinoJson.h>
#include <stddef.h>
#include <stdint.h>

/** Resolve a band-dependent colour for this rule/payload. Returns false when unused. */
bool resolveBandGroupRgb(const JsonObject& rule, const uint8_t* payload, size_t plen,
                         uint8_t unitNumber, uint8_t& r, uint8_t& g, uint8_t& b);
