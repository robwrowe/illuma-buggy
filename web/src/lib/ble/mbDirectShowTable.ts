/**
 * Built-in MagicBand show looks for direct WLED fire.
 * Independent of the loaded profile. Extract layouts match the current mb_* rules.
 */
export const DIRECT_SHOW_SEGMENT_MAP = {
  "id": "sm2orlsoq",
  "name": "all",
  "ledmap": 0,
  "segments": [
    {
      "id": "seg2orlnkd",
      "name": "",
      "wledSegId": 0,
      "start": 0,
      "stop": 85,
      "grp": 1,
      "spc": 0,
      "of": 0,
      "rev": false,
      "mi": false,
      "blend": "top",
      "fx": 0,
      "sx": 128,
      "ix": 128,
      "pal": 5,
      "presetId": "mr3wh5hkqbqb",
      "presetVariables": {},
      "colors": [
        "#000000",
        "#000000",
        "#000000"
      ],
      "maskAssignment": "all"
    }
  ]
};

export const DIRECT_SHOW_RULES = [
  {
    "id": "rmbchase",
    "name": "mb_chase",
    "enabled": true,
    "priority": 41,
    "ignoreLowerPriority": false,
    "ignoreAllOtherRules": false,
    "reportAsUnmatched": false,
    "match": {
      "mode": "all",
      "name": "signature",
      "children": [
        {
          "mode": "some",
          "children": [
            {
              "type": "containsInstruction",
              "value": "7B",
              "op": "eq",
              "name": "step"
            },
            {
              "type": "containsInstruction",
              "value": "D246",
              "op": "eq",
              "name": "chase params"
            }
          ]
        },
        {
          "type": "containsInstruction",
          "value": "D065",
          "op": "neq"
        },
        {
          "type": "containsInstruction",
          "value": "488D",
          "op": "neq"
        },
        {
          "type": "containsInstruction",
          "value": "898351",
          "op": "neq"
        }
      ]
    },
    "colorSources": [],
    "extract": [
      {
        "name": "mb0-0f",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb1-0f",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb1"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb2-0f",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb2"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb3-0f",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb3"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb4-0f",
        "source": "payloadBits",
        "offset": 5,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb4"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb0-0e",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "0E"
      },
      {
        "name": "mb0-29",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb1-29",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb1"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb2-29",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb2"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb3-29",
        "source": "payloadBits",
        "offset": 5,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb3"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb4-29",
        "source": "payloadBits",
        "offset": 6,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb4"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "sx",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 32,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "sx"
          }
        ],
        "instruction": "7B"
      },
      {
        "name": "ix",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 127,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "ix"
          }
        ],
        "instruction": "D246"
      },
      {
        "name": "band-frame",
        "source": "payloadBits",
        "offset": 0,
        "anchor": {
          "byte": "E9",
          "occurrence": 1,
          "searchFrom": 0,
          "searchLen": 0,
          "deltaBytes": 3
        },
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 6,
        "bitCount": 2,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "c3"
          }
        ]
      }
    ],
    "presetId": "",
    "segmentMapId": "sm2orlsoq",
    "effect": {
      "enabled": true,
      "fx": -1,
      "pal": -1,
      "sx": 128,
      "ix": 128,
      "mbFxOffset": 0,
      "mbPalette": true
    },
    "segmentOverrides": {
      "seg2orlnkd": {
        "fx": {
          "mode": "default"
        },
        "pal": {
          "mode": "default"
        },
        "sx": {
          "mode": "default"
        },
        "ix": {
          "mode": "default"
        },
        "blend": {
          "mode": "stored"
        },
        "c1": {
          "mode": "stored"
        },
        "c2": {
          "mode": "stored"
        },
        "c3": {
          "mode": "stored"
        },
        "o1": {
          "mode": "stored"
        },
        "o2": {
          "mode": "stored"
        },
        "o3": {
          "mode": "stored"
        },
        "rev": {
          "mode": "stored"
        },
        "mi": {
          "mode": "stored"
        },
        "colors": [
          {
            "mode": "stored"
          },
          {
            "mode": "stored"
          },
          {
            "mode": "stored"
          }
        ]
      }
    }
  },
  {
    "id": "rmbmix",
    "name": "mb_color_mix",
    "enabled": true,
    "priority": 42,
    "ignoreLowerPriority": false,
    "ignoreAllOtherRules": false,
    "reportAsUnmatched": false,
    "match": {
      "mode": "all",
      "name": "signature",
      "children": [
        {
          "type": "containsInstruction",
          "value": "D065",
          "op": "eq",
          "name": "color mix offset"
        },
        {
          "type": "containsInstruction",
          "value": "898351",
          "op": "neq"
        }
      ]
    },
    "colorSources": [],
    "extract": [
      {
        "name": "mb0-0f",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb1-0f",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb1"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb2-0f",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb2"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb3-0f",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb3"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb4-0f",
        "source": "payloadBits",
        "offset": 5,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb4"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb0-0e",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "0E"
      },
      {
        "name": "mb0-29",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb1-29",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb1"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb2-29",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb2"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb3-29",
        "source": "payloadBits",
        "offset": 5,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb3"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb4-29",
        "source": "payloadBits",
        "offset": 6,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb4"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "sx",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "sx"
          }
        ],
        "instruction": "D146"
      },
      {
        "name": "ix",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "ix"
          }
        ],
        "instruction": "D065"
      },
      {
        "name": "c1",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 32,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "c1"
          }
        ],
        "instruction": "7B"
      },
      {
        "name": "band-frame",
        "source": "payloadBits",
        "offset": 0,
        "anchor": {
          "byte": "E9",
          "occurrence": 1,
          "searchFrom": 0,
          "searchLen": 0,
          "deltaBytes": 3
        },
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 6,
        "bitCount": 2,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "c2"
          }
        ]
      },
      {
        "name": "c3",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "c3"
          }
        ],
        "instruction": "D146"
      },
      {
        "name": "o1",
        "source": "payloadBits",
        "offset": 0,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 4,
        "bitCount": 1,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "o1"
          }
        ],
        "instruction": "30"
      },
      {
        "name": "o2",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 6,
        "bitCount": 1,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "o2"
          }
        ],
        "instruction": "D146"
      },
      {
        "name": "o3",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 5,
        "bitCount": 1,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "o3"
          }
        ],
        "instruction": "D146"
      }
    ],
    "presetId": "",
    "segmentMapId": "sm2orlsoq",
    "effect": {
      "enabled": true,
      "fx": -1,
      "pal": -1,
      "sx": 128,
      "ix": 0,
      "mbFxOffset": 1,
      "mbPalette": true,
      "o1": false
    },
    "segmentOverrides": {
      "seg2orlnkd": {
        "fx": {
          "mode": "default"
        },
        "pal": {
          "mode": "default"
        },
        "sx": {
          "mode": "default"
        },
        "ix": {
          "mode": "custom",
          "value": 0
        },
        "blend": {
          "mode": "stored"
        },
        "c1": {
          "mode": "stored"
        },
        "c2": {
          "mode": "stored"
        },
        "c3": {
          "mode": "stored"
        },
        "o1": {
          "mode": "custom",
          "value": false
        },
        "o2": {
          "mode": "stored"
        },
        "o3": {
          "mode": "stored"
        },
        "rev": {
          "mode": "stored"
        },
        "mi": {
          "mode": "stored"
        },
        "colors": [
          {
            "mode": "stored"
          },
          {
            "mode": "stored"
          },
          {
            "mode": "stored"
          }
        ]
      }
    }
  },
  {
    "id": "rmbtwinkle",
    "name": "mb_twinkle",
    "enabled": true,
    "priority": 43,
    "ignoreLowerPriority": false,
    "ignoreAllOtherRules": false,
    "reportAsUnmatched": false,
    "match": {
      "mode": "all",
      "name": "signature",
      "children": [
        {
          "type": "containsInstruction",
          "value": "59",
          "op": "eq",
          "name": "twinkle"
        },
        {
          "type": "containsInstruction",
          "value": "898351",
          "op": "neq"
        }
      ]
    },
    "colorSources": [],
    "extract": [
      {
        "name": "mb0-0f",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb1-0f",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb1"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb2-0f",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb2"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb3-0f",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb3"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb4-0f",
        "source": "payloadBits",
        "offset": 5,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb4"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb0-0e",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "0E"
      },
      {
        "name": "mb0-29",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb1-29",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb1"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb2-29",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb2"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb3-29",
        "source": "payloadBits",
        "offset": 5,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb3"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb4-29",
        "source": "payloadBits",
        "offset": 6,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb4"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "sx",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "sx"
          }
        ],
        "instruction": "59"
      },
      {
        "name": "ix",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "ix"
          }
        ],
        "instruction": "59"
      },
      {
        "name": "band-frame",
        "source": "payloadBits",
        "offset": 0,
        "anchor": {
          "byte": "E9",
          "occurrence": 1,
          "searchFrom": 0,
          "searchLen": 0,
          "deltaBytes": 3
        },
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 6,
        "bitCount": 2,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "c3"
          }
        ]
      }
    ],
    "presetId": "",
    "segmentMapId": "sm2orlsoq",
    "effect": {
      "enabled": true,
      "fx": -1,
      "pal": -1,
      "sx": 128,
      "ix": 128,
      "mbFxOffset": 2,
      "mbPalette": true
    },
    "segmentOverrides": {
      "seg2orlnkd": {
        "fx": {
          "mode": "default"
        },
        "pal": {
          "mode": "default"
        },
        "sx": {
          "mode": "default"
        },
        "ix": {
          "mode": "default"
        },
        "blend": {
          "mode": "stored"
        },
        "c1": {
          "mode": "stored"
        },
        "c2": {
          "mode": "stored"
        },
        "c3": {
          "mode": "stored"
        },
        "o1": {
          "mode": "stored"
        },
        "o2": {
          "mode": "stored"
        },
        "o3": {
          "mode": "stored"
        },
        "rev": {
          "mode": "stored"
        },
        "mi": {
          "mode": "stored"
        },
        "colors": [
          {
            "mode": "stored"
          },
          {
            "mode": "stored"
          },
          {
            "mode": "stored"
          }
        ]
      }
    }
  },
  {
    "id": "rmbshimmer",
    "name": "mb_shimmer",
    "enabled": true,
    "priority": 44,
    "ignoreLowerPriority": false,
    "ignoreAllOtherRules": false,
    "reportAsUnmatched": false,
    "match": {
      "mode": "all",
      "name": "signature",
      "children": [
        {
          "type": "containsInstruction",
          "value": "5C",
          "op": "eq",
          "name": "shimmer"
        },
        {
          "type": "containsInstruction",
          "value": "898351",
          "op": "neq"
        }
      ]
    },
    "colorSources": [],
    "extract": [
      {
        "name": "mb0-0f",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb1-0f",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb1"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb2-0f",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb2"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb3-0f",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb3"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb4-0f",
        "source": "payloadBits",
        "offset": 5,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb4"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb0-0e",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "0E"
      },
      {
        "name": "mb0-29",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb1-29",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb1"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb2-29",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb2"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb3-29",
        "source": "payloadBits",
        "offset": 5,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb3"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb4-29",
        "source": "payloadBits",
        "offset": 6,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb4"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "sx",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "sx"
          }
        ],
        "instruction": "5C"
      },
      {
        "name": "ix",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "ix"
          }
        ],
        "instruction": "5C"
      },
      {
        "name": "c1",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "c1"
          }
        ],
        "instruction": "5C"
      }
    ],
    "presetId": "",
    "segmentMapId": "sm2orlsoq",
    "effect": {
      "enabled": true,
      "fx": -1,
      "pal": -1,
      "sx": 128,
      "ix": 128,
      "mbFxOffset": 3,
      "mbPalette": true
    },
    "segmentOverrides": {
      "seg2orlnkd": {
        "fx": {
          "mode": "default"
        },
        "pal": {
          "mode": "default"
        },
        "sx": {
          "mode": "default"
        },
        "ix": {
          "mode": "default"
        },
        "blend": {
          "mode": "stored"
        },
        "c1": {
          "mode": "stored"
        },
        "c2": {
          "mode": "stored"
        },
        "c3": {
          "mode": "stored"
        },
        "o1": {
          "mode": "stored"
        },
        "o2": {
          "mode": "stored"
        },
        "o3": {
          "mode": "stored"
        },
        "rev": {
          "mode": "stored"
        },
        "mi": {
          "mode": "stored"
        },
        "colors": [
          {
            "mode": "stored"
          },
          {
            "mode": "stored"
          },
          {
            "mode": "stored"
          }
        ]
      }
    }
  },
  {
    "id": "rmbheart",
    "name": "mb_heartbeat",
    "enabled": true,
    "priority": 45,
    "ignoreLowerPriority": false,
    "ignoreAllOtherRules": false,
    "reportAsUnmatched": false,
    "match": {
      "mode": "all",
      "name": "signature",
      "children": [
        {
          "type": "containsInstruction",
          "value": "5B",
          "op": "eq",
          "name": "heartbeat"
        },
        {
          "type": "containsInstruction",
          "value": "898351",
          "op": "neq"
        }
      ]
    },
    "colorSources": [],
    "extract": [
      {
        "name": "mb0-0f",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb1-0f",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb1"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb2-0f",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb2"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb3-0f",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb3"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb4-0f",
        "source": "payloadBits",
        "offset": 5,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb4"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb0-0e",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "0E"
      },
      {
        "name": "mb0-29",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb1-29",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb1"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb2-29",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb2"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb3-29",
        "source": "payloadBits",
        "offset": 5,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb3"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb4-29",
        "source": "payloadBits",
        "offset": 6,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb4"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "sx",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 10,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "sx"
          }
        ],
        "instruction": "D13D"
      },
      {
        "name": "ix",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "ix"
          }
        ],
        "instruction": "5B"
      },
      {
        "name": "c1",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "c1"
          }
        ],
        "instruction": "5B"
      },
      {
        "name": "c3",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 6,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "c3"
          }
        ],
        "instruction": "D13D"
      },
      {
        "name": "o1",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 1,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "o1"
          }
        ],
        "instruction": "48"
      }
    ],
    "presetId": "",
    "segmentMapId": "sm2orlsoq",
    "effect": {
      "enabled": true,
      "fx": -1,
      "pal": -1,
      "sx": 128,
      "ix": 128,
      "mbFxOffset": 4,
      "mbPalette": true
    },
    "segmentOverrides": {
      "seg2orlnkd": {
        "fx": {
          "mode": "default"
        },
        "pal": {
          "mode": "default"
        },
        "sx": {
          "mode": "default"
        },
        "ix": {
          "mode": "default"
        },
        "blend": {
          "mode": "stored"
        },
        "c1": {
          "mode": "stored"
        },
        "c2": {
          "mode": "stored"
        },
        "c3": {
          "mode": "stored"
        },
        "o1": {
          "mode": "stored"
        },
        "o2": {
          "mode": "stored"
        },
        "o3": {
          "mode": "stored"
        },
        "rev": {
          "mode": "stored"
        },
        "mi": {
          "mode": "stored"
        },
        "colors": [
          {
            "mode": "stored"
          },
          {
            "mode": "stored"
          },
          {
            "mode": "stored"
          }
        ]
      }
    }
  },
  {
    "id": "rmbpulse",
    "name": "mb_pulse",
    "enabled": true,
    "priority": 46,
    "ignoreLowerPriority": false,
    "ignoreAllOtherRules": false,
    "reportAsUnmatched": false,
    "match": {
      "mode": "all",
      "name": "signature",
      "children": [
        {
          "mode": "some",
          "children": [
            {
              "type": "containsInstruction",
              "value": "D241",
              "op": "eq"
            },
            {
              "type": "containsInstruction",
              "value": "D23D",
              "op": "eq"
            },
            {
              "type": "containsInstruction",
              "value": "5A",
              "op": "eq"
            },
            {
              "type": "containsInstruction",
              "value": "D13D",
              "op": "eq",
              "name": "pulse osc"
            }
          ]
        },
        {
          "type": "containsInstruction",
          "value": "898351",
          "op": "neq"
        }
      ]
    },
    "colorSources": [],
    "extract": [
      {
        "name": "mb0-0f",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb1-0f",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb1"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb2-0f",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb2"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb3-0f",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb3"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb4-0f",
        "source": "payloadBits",
        "offset": 5,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb4"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb0-0e",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "0E"
      },
      {
        "name": "mb0-29",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb1-29",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb1"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb2-29",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb2"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb3-29",
        "source": "payloadBits",
        "offset": 5,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb3"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb4-29",
        "source": "payloadBits",
        "offset": 6,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb4"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "sx-d241",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "sx"
          }
        ],
        "instruction": "D241"
      },
      {
        "name": "ix-d241",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "ix"
          }
        ],
        "instruction": "D241"
      },
      {
        "name": "c3-d241",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "c3"
          }
        ],
        "instruction": "D241"
      },
      {
        "name": "o1-d241",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 7,
        "bitCount": 1,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "o1"
          }
        ],
        "instruction": "D241"
      },
      {
        "name": "o2-d241",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 6,
        "bitCount": 1,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "o2"
          }
        ],
        "instruction": "D241"
      },
      {
        "name": "o3-d241",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 5,
        "bitCount": 1,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "o3"
          }
        ],
        "instruction": "D241"
      },
      {
        "name": "sx-5a",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "sx"
          }
        ],
        "instruction": "5A"
      },
      {
        "name": "c1-5a",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "c1"
          }
        ],
        "instruction": "5A"
      },
      {
        "name": "c3-5a",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "c3"
          }
        ],
        "instruction": "5A"
      },
      {
        "name": "o1-5a",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 7,
        "bitCount": 1,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "o1"
          }
        ],
        "instruction": "5A"
      },
      {
        "name": "o2-5a",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 6,
        "bitCount": 1,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "o2"
          }
        ],
        "instruction": "5A"
      },
      {
        "name": "o3-5a",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 5,
        "bitCount": 1,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "o3"
          }
        ],
        "instruction": "5A"
      },
      {
        "name": "c2-5a",
        "source": "payloadBits",
        "offset": 0,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 1,
        "paletteMap": false,
        "curve": {
          "type": "linear",
          "inMin": 0,
          "inMax": 0,
          "outMin": 0,
          "outMax": 0,
          "exponent": 2,
          "outScale": 50
        },
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "c2"
          }
        ],
        "instruction": "5A"
      },
      {
        "name": "sx-d23d",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "sx"
          }
        ],
        "instruction": "D23D"
      },
      {
        "name": "ix-d23d",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "ix"
          }
        ],
        "instruction": "D23D"
      },
      {
        "name": "c3-d23d",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "c3"
          }
        ],
        "instruction": "D23D"
      },
      {
        "name": "o1-d23d",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 7,
        "bitCount": 1,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "o1"
          }
        ],
        "instruction": "D23D"
      },
      {
        "name": "o2-d23d",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 6,
        "bitCount": 1,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "o2"
          }
        ],
        "instruction": "D23D"
      },
      {
        "name": "o3-d23d",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 5,
        "bitCount": 1,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "o3"
          }
        ],
        "instruction": "D23D"
      },
      {
        "name": "c2-d23d",
        "source": "payloadBits",
        "offset": 0,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 1,
        "paletteMap": false,
        "curve": {
          "type": "linear",
          "inMin": 0,
          "inMax": 0,
          "outMin": 0,
          "outMax": 0,
          "exponent": 2,
          "outScale": 50
        },
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "c2"
          }
        ],
        "instruction": "D23D"
      },
      {
        "name": "sx-d13d",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "sx"
          }
        ],
        "instruction": "D13D"
      },
      {
        "name": "ix-d13d",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 128,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "ix"
          }
        ],
        "instruction": "D13D"
      },
      {
        "name": "c3-d13d",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "c3"
          }
        ],
        "instruction": "D13D"
      },
      {
        "name": "c2-d13d",
        "source": "payloadBits",
        "offset": 0,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 1,
        "paletteMap": false,
        "curve": {
          "type": "linear",
          "inMin": 0,
          "inMax": 0,
          "outMin": 0,
          "outMax": 0,
          "exponent": 2,
          "outScale": 50
        },
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "c2"
          }
        ],
        "instruction": "D13D"
      }
    ],
    "presetId": "",
    "segmentMapId": "sm2orlsoq",
    "effect": {
      "enabled": true,
      "fx": -1,
      "pal": -1,
      "sx": 128,
      "ix": 128,
      "mbFxOffset": 5,
      "mbPalette": true
    },
    "segmentOverrides": {
      "seg2orlnkd": {
        "fx": {
          "mode": "default"
        },
        "pal": {
          "mode": "default"
        },
        "sx": {
          "mode": "default"
        },
        "ix": {
          "mode": "stored"
        },
        "blend": {
          "mode": "stored"
        },
        "c1": {
          "mode": "custom",
          "value": 64
        },
        "c2": {
          "mode": "stored"
        },
        "c3": {
          "mode": "stored"
        },
        "o1": {
          "mode": "stored"
        },
        "o2": {
          "mode": "stored"
        },
        "o3": {
          "mode": "stored"
        },
        "rev": {
          "mode": "stored"
        },
        "mi": {
          "mode": "stored"
        },
        "colors": [
          {
            "mode": "stored"
          },
          {
            "mode": "stored"
          },
          {
            "mode": "stored"
          }
        ]
      }
    }
  },
  {
    "id": "rmbalt",
    "name": "mb_alternate",
    "enabled": true,
    "priority": 47,
    "ignoreLowerPriority": false,
    "ignoreAllOtherRules": false,
    "reportAsUnmatched": false,
    "match": {
      "mode": "all",
      "name": "signature",
      "children": [
        {
          "mode": "some",
          "name": "alternate",
          "children": [
            {
              "type": "containsInstruction",
              "value": "488D",
              "op": "eq",
              "name": "alternate 8D"
            },
            {
              "type": "containsInstruction",
              "value": "488F",
              "op": "eq",
              "name": "builtin 8F inner/outer"
            }
          ]
        },
        {
          "type": "containsInstruction",
          "value": "898351",
          "op": "neq"
        }
      ]
    },
    "colorSources": [],
    "extract": [
      {
        "name": "mb0-0f",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb1-0f",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb1"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb2-0f",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb2"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb3-0f",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb3"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb4-0f",
        "source": "payloadBits",
        "offset": 5,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb4"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb0-0e",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "0E"
      },
      {
        "name": "mb0-29",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb1-29",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb1"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb2-29",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb2"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb3-29",
        "source": "payloadBits",
        "offset": 5,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb3"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb4-29",
        "source": "payloadBits",
        "offset": 6,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb4"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "sx",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "sx"
          }
        ],
        "instruction": "D246"
      },
      {
        "name": "sx-d146",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "sx"
          }
        ],
        "instruction": "D146"
      },
      {
        "name": "ix-d146",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "ix"
          }
        ],
        "instruction": "D146"
      },
      {
        "name": "ix",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "ix"
          }
        ],
        "instruction": "D246"
      },
      {
        "name": "c3",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "c3"
          }
        ],
        "instruction": "D246"
      },
      {
        "name": "c3-d146",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "c3"
          }
        ],
        "instruction": "D146"
      },
      {
        "name": "o2",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 6,
        "bitCount": 1,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "o2"
          }
        ],
        "instruction": "D246"
      },
      {
        "name": "o3",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 5,
        "bitCount": 1,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "o3"
          }
        ],
        "instruction": "D246"
      }
    ],
    "presetId": "",
    "segmentMapId": "sm2orlsoq",
    "effect": {
      "enabled": true,
      "fx": -1,
      "pal": -1,
      "sx": 128,
      "ix": 128,
      "mbFxOffset": 6,
      "mbPalette": true
    },
    "segmentOverrides": {
      "seg2orlnkd": {
        "fx": {
          "mode": "default"
        },
        "pal": {
          "mode": "default"
        },
        "sx": {
          "mode": "default"
        },
        "ix": {
          "mode": "default"
        },
        "blend": {
          "mode": "stored"
        },
        "c1": {
          "mode": "stored"
        },
        "c2": {
          "mode": "stored"
        },
        "c3": {
          "mode": "stored"
        },
        "o1": {
          "mode": "stored"
        },
        "o2": {
          "mode": "stored"
        },
        "o3": {
          "mode": "stored"
        },
        "rev": {
          "mode": "stored"
        },
        "mi": {
          "mode": "stored"
        },
        "colors": [
          {
            "mode": "stored"
          },
          {
            "mode": "stored"
          },
          {
            "mode": "stored"
          }
        ]
      }
    }
  },
  {
    "id": "rmbgrad",
    "name": "mb_gradient",
    "enabled": true,
    "priority": 48,
    "ignoreLowerPriority": false,
    "ignoreAllOtherRules": false,
    "reportAsUnmatched": false,
    "match": {
      "mode": "all",
      "name": "signature",
      "children": [
        {
          "mode": "some",
          "children": [
            {
              "type": "containsInstruction",
              "value": "4897",
              "op": "eq"
            },
            {
              "type": "containsInstruction",
              "value": "4896",
              "op": "eq"
            }
          ]
        },
        {
          "type": "containsInstruction",
          "value": "D04D",
          "op": "neq"
        },
        {
          "type": "containsInstruction",
          "value": "898351",
          "op": "neq"
        }
      ]
    },
    "colorSources": [],
    "extract": [
      {
        "name": "mb0-0f",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb1-0f",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb1"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb2-0f",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb2"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb3-0f",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb3"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb4-0f",
        "source": "payloadBits",
        "offset": 5,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb4"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb0-0e",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "0E"
      },
      {
        "name": "mb0-29",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb1-29",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb1"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb2-29",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb2"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb3-29",
        "source": "payloadBits",
        "offset": 5,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb3"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb4-29",
        "source": "payloadBits",
        "offset": 6,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb4"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "sx",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "sx"
          }
        ],
        "instruction": "D146"
      },
      {
        "name": "ix",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "ix"
          }
        ],
        "instruction": "D04E"
      },
      {
        "name": "c1",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "c1"
          }
        ],
        "instruction": "D00E"
      },
      {
        "name": "band-frame",
        "source": "payloadBits",
        "offset": 0,
        "anchor": {
          "byte": "E9",
          "occurrence": 1,
          "searchFrom": 0,
          "searchLen": 0,
          "deltaBytes": 3
        },
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 6,
        "bitCount": 2,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "c2"
          }
        ]
      },
      {
        "name": "c3",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "c3"
          }
        ],
        "instruction": "D146"
      },
      {
        "name": "o1",
        "source": "payloadBits",
        "offset": 0,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 4,
        "bitCount": 1,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "o1"
          }
        ],
        "instruction": "30"
      },
      {
        "name": "o2",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 1,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "o2"
          }
        ],
        "instruction": "48"
      },
      {
        "name": "o3",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 6,
        "bitCount": 1,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "o3"
          }
        ],
        "instruction": "D146"
      }
    ],
    "presetId": "",
    "segmentMapId": "sm2orlsoq",
    "effect": {
      "enabled": true,
      "fx": -1,
      "pal": -1,
      "sx": 128,
      "ix": 128,
      "mbFxOffset": 7,
      "mbPalette": true
    },
    "segmentOverrides": {
      "seg2orlnkd": {
        "fx": {
          "mode": "default"
        },
        "pal": {
          "mode": "default"
        },
        "sx": {
          "mode": "default"
        },
        "ix": {
          "mode": "custom",
          "value": 0
        },
        "blend": {
          "mode": "stored"
        },
        "c1": {
          "mode": "stored"
        },
        "c2": {
          "mode": "stored"
        },
        "c3": {
          "mode": "stored"
        },
        "o1": {
          "mode": "custom",
          "value": false
        },
        "o2": {
          "mode": "stored"
        },
        "o3": {
          "mode": "stored"
        },
        "rev": {
          "mode": "stored"
        },
        "mi": {
          "mode": "stored"
        },
        "colors": [
          {
            "mode": "stored"
          },
          {
            "mode": "stored"
          },
          {
            "mode": "stored"
          }
        ]
      }
    }
  },
  {
    "id": "rmbdot",
    "name": "mb_dot",
    "enabled": true,
    "priority": 49,
    "ignoreLowerPriority": false,
    "ignoreAllOtherRules": false,
    "reportAsUnmatched": false,
    "match": {
      "mode": "all",
      "name": "signature",
      "children": [
        {
          "type": "containsInstruction",
          "value": "D165",
          "op": "eq",
          "name": "dot"
        },
        {
          "type": "containsInstruction",
          "value": "898351",
          "op": "neq"
        }
      ]
    },
    "colorSources": [],
    "extract": [
      {
        "name": "mb0-0f",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb1-0f",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb1"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb2-0f",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb2"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb3-0f",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb3"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb4-0f",
        "source": "payloadBits",
        "offset": 5,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb4"
          }
        ],
        "instruction": "0F"
      },
      {
        "name": "mb0-0e",
        "source": "payloadBits",
        "offset": 1,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "0E"
      },
      {
        "name": "mb0-29",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb0"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb1-29",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb1"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb2-29",
        "source": "payloadBits",
        "offset": 4,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb2"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb3-29",
        "source": "payloadBits",
        "offset": 5,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb3"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "mb4-29",
        "source": "payloadBits",
        "offset": 6,
        "fallbackValue": 255,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 5,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "mb4"
          }
        ],
        "instruction": "29"
      },
      {
        "name": "sx",
        "source": "payloadBits",
        "offset": 3,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "sx"
          }
        ],
        "instruction": "D165"
      },
      {
        "name": "ix",
        "source": "payloadBits",
        "offset": 2,
        "fallbackValue": 0,
        "requireAnchor": false,
        "bitStart": 0,
        "bitCount": 8,
        "paletteMap": false,
        "targets": [
          {
            "kind": "segmentField",
            "segmentId": "seg2orlnkd",
            "field": "ix"
          }
        ],
        "instruction": "D165"
      }
    ],
    "presetId": "",
    "segmentMapId": "sm2orlsoq",
    "effect": {
      "enabled": true,
      "fx": -1,
      "pal": -1,
      "sx": 128,
      "ix": 128,
      "mbFxOffset": 8,
      "mbPalette": true
    },
    "segmentOverrides": {
      "seg2orlnkd": {
        "fx": {
          "mode": "default"
        },
        "pal": {
          "mode": "default"
        },
        "sx": {
          "mode": "default"
        },
        "ix": {
          "mode": "default"
        },
        "blend": {
          "mode": "stored"
        },
        "c1": {
          "mode": "stored"
        },
        "c2": {
          "mode": "stored"
        },
        "c3": {
          "mode": "stored"
        },
        "o1": {
          "mode": "stored"
        },
        "o2": {
          "mode": "stored"
        },
        "o3": {
          "mode": "stored"
        },
        "rev": {
          "mode": "stored"
        },
        "mi": {
          "mode": "stored"
        },
        "colors": [
          {
            "mode": "stored"
          },
          {
            "mode": "stored"
          },
          {
            "mode": "stored"
          }
        ]
      }
    }
  }
];

export const DIRECT_SHOW_MAPPING = {
  version: 1,
  rules: DIRECT_SHOW_RULES,
  segmentMaps: [DIRECT_SHOW_SEGMENT_MAP],
  timingModels: [],
  defaultPresetId: '',
  colors: [
  "#64C8FF",
  "#4489FF",
  "#1050FD",
  "#2800FF",
  "#0000FF",
  "#B74DFF",
  "#D799FF",
  "#6009E3",
  "#AF00FF",
  "#F361F3",
  "#C336C3",
  "#C10BC1",
  "#FF00E8",
  "#FF00C8",
  "#FF000A",
  "#FF8205",
  "#FFA020",
  "#FF8C05",
  "#FFFF00",
  "#FF6400",
  "#FF3200",
  "#FF0000",
  "#00FFFF",
  "#32FFC8",
  "#00C878",
  "#00FF00",
  "#6EFF00",
  "#E6E6FF",
  "#FFFFFF",
  "#000000",
  "#FF9933",
  "#FF00FF"
],
  gradients: {},
};
