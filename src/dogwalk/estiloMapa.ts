import type { StyleSpecification } from "maplibre-gl";

/**
 * Mapa em estilo "desenho": dados do OpenStreetMap em vetor pelo OpenFreeMap (grátis, sem chave),
 * pintados por nós — papel creme, ruas brancas com contorno marrom, prédios com sombrinha, parques verdes, água azul.
 */
const TINTA = "#6B4F35";
const FONTE = ["Noto Sans Bold"];

export const ESTILO_DESENHO: StyleSpecification = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {
    omt: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
  },
  layers: [
    { id: "papel", type: "background", paint: { "background-color": "#F4ECD6" } },
    {
      id: "uso-solo", type: "fill", source: "omt", "source-layer": "landuse",
      filter: ["in", ["get", "class"], ["literal", ["residential", "suburb", "neighbourhood"]]],
      paint: { "fill-color": "#F0E4C4" },
    },
    {
      id: "uso-escola", type: "fill", source: "omt", "source-layer": "landuse",
      filter: ["in", ["get", "class"], ["literal", ["school", "university", "hospital", "stadium", "pitch"]]],
      paint: { "fill-color": "#FBE2B4" },
    },
    {
      id: "grama", type: "fill", source: "omt", "source-layer": "landcover",
      filter: ["in", ["get", "class"], ["literal", ["grass", "farmland", "wetland"]]],
      paint: { "fill-color": "#BFE08A" },
    },
    {
      id: "mata", type: "fill", source: "omt", "source-layer": "landcover",
      filter: ["==", ["get", "class"], "wood"],
      paint: { "fill-color": "#93CC63" },
    },
    { id: "parque", type: "fill", source: "omt", "source-layer": "park", paint: { "fill-color": "#A8D872" } },
    { id: "parque-borda", type: "line", source: "omt", "source-layer": "park", paint: { "line-color": "#6FAE3E", "line-width": 2, "line-dasharray": [2, 1.5] } },
    { id: "agua", type: "fill", source: "omt", "source-layer": "water", paint: { "fill-color": "#86CDEB" } },
    { id: "agua-borda", type: "line", source: "omt", "source-layer": "water", paint: { "line-color": "#3E8FB8", "line-width": 2 } },
    { id: "rio", type: "line", source: "omt", "source-layer": "waterway", paint: { "line-color": "#86CDEB", "line-width": 3 } },
    // caminhos de terra/calçada tracejados
    {
      id: "trilha", type: "line", source: "omt", "source-layer": "transportation", minzoom: 14,
      filter: ["in", ["get", "class"], ["literal", ["path", "track"]]],
      layout: { "line-cap": "round" },
      paint: { "line-color": "#C9A46B", "line-width": 2.2, "line-dasharray": [1.5, 1.5] },
    },
    // ruas: contorno marrom grosso + miolo
    {
      id: "rua-contorno", type: "line", source: "omt", "source-layer": "transportation",
      filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service"]]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": TINTA,
        "line-width": ["interpolate", ["exponential", 1.6], ["zoom"], 12, 1.5, 15, ["match", ["get", "class"], ["motorway", "trunk", "primary"], 14, ["secondary", "tertiary"], 11, 7], 18, ["match", ["get", "class"], ["motorway", "trunk", "primary"], 40, ["secondary", "tertiary"], 32, 20]],
      },
    },
    {
      id: "rua", type: "line", source: "omt", "source-layer": "transportation",
      filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service"]]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": ["match", ["get", "class"], ["motorway", "trunk", "primary"], "#FFD27A", "#FFFFFF"],
        "line-width": ["interpolate", ["exponential", 1.6], ["zoom"], 12, 0.8, 15, ["match", ["get", "class"], ["motorway", "trunk", "primary"], 10, ["secondary", "tertiary"], 8, 4.5], 18, ["match", ["get", "class"], ["motorway", "trunk", "primary"], 34, ["secondary", "tertiary"], 27, 16]],
      },
    },
    // prédios com sombrinha deslocada (cara de desenho)
    {
      id: "predio-sombra", type: "fill", source: "omt", "source-layer": "building", minzoom: 14.5,
      paint: { "fill-color": "#C8A574", "fill-translate": [2.5, 2.5] },
    },
    {
      id: "predio", type: "fill", source: "omt", "source-layer": "building", minzoom: 14.5,
      paint: { "fill-color": "#FFF3DA", "fill-outline-color": TINTA },
    },
    {
      id: "rua-nome", type: "symbol", source: "omt", "source-layer": "transportation_name", minzoom: 14,
      layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": FONTE, "text-size": 12, "text-max-angle": 30 },
      paint: { "text-color": TINTA, "text-halo-color": "#FFFFFF", "text-halo-width": 2 },
    },
    {
      id: "agua-nome", type: "symbol", source: "omt", "source-layer": "water_name",
      layout: { "text-field": ["get", "name"], "text-font": FONTE, "text-size": 13 },
      paint: { "text-color": "#2C6F92", "text-halo-color": "#E6F6FC", "text-halo-width": 2 },
    },
    {
      id: "lugar", type: "symbol", source: "omt", "source-layer": "place",
      filter: ["in", ["get", "class"], ["literal", ["suburb", "neighbourhood", "quarter", "city", "town"]]],
      layout: { "text-field": ["get", "name"], "text-font": FONTE, "text-size": ["match", ["get", "class"], ["city", "town"], 17, 14], "text-transform": "uppercase", "text-letter-spacing": 0.08 },
      paint: { "text-color": "#8A6A45", "text-halo-color": "#F4ECD6", "text-halo-width": 2.5 },
    },
  ],
};

export const CREDITO = '<a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';
