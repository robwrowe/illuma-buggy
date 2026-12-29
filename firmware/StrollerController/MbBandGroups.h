#pragma once

#include <ArduinoJson.h>
#include <stddef.h>
#include <stdint.h>

/**
 * Resolve the palette index a band-dependent rule picks for this payload.
 * Returns false when unused or when the gradient table is unknown.
 */
bool resolveBandGroupPal(const JsonObject& rule, const uint8_t* payload, size_t plen,
                         uint8_t unitNumber, uint8_t& pal);

/** Resolve a band-dependent colour for this rule/payload. Returns false when unused. */
bool resolveBandGroupRgb(const JsonObject& rule, const uint8_t* payload, size_t plen,
                         uint8_t unitNumber, uint8_t& r, uint8_t& g, uint8_t& b);
