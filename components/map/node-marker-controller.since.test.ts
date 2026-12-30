// @vitest-environment jsdom
//
// Couvre le filtre « Vus » de refreshNodes : seuls les nodes entendus dans la
// période choisie sont envoyés à la source MapLibre.
import { describe, it, expect, vi } from "vitest";

vi.mock("maplibre-gl", () => ({
  default: { Marker: class {}, Popup: class { remove() { return this; } } },
}));

const { createNodeMarkerController } = await import("./node-marker-controller");

const hoursAgo = (h: number) =>
  new Date(Date.now() - h * 3_600_000).toISOString();

function visibleIds(
  nodesProps: Record<string, unknown>[],
  sinceH: number,
): string[] {
  const nodes = new Map<string, GeoJSON.Feature>();
  for (const p of nodesProps) {
    nodes.set(String(p.nodeId), {
      type: "Feature",
      geometry: { type: "Point", coordinates: [55.5, -21.1] },
      properties: p,
    });
  }
  let sent: GeoJSON.Feature[] = [];
  const map = {
    getSource: () => ({
      setData: (data: GeoJSON.FeatureCollection) => {
        sent = data.features;
      },
    }),
  };

  createNodeMarkerController({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    map: map as any,
    tapToPreview: false,
    maxLinkDistanceKm: 20,
    nodes,
    getFilters: () => ({ search: "", role: "", sinceH, hopFilter: "all" }),
    getMinHopByNode: () => new Map(),
    getBridgeNodeIds: () => new Set(),
    getHoverByNode: () => new Map(),
    onOpenNode: () => {},
  }).refreshNodes();

  return sent.map((f) => String(f.properties?.nodeId));
}

const reseau = [
  { nodeId: "!frais", lastSeen: hoursAgo(2), isGateway: false },
  { nodeId: "!vieux", lastSeen: hoursAgo(30), isGateway: false },
  { nodeId: "!gw-muette", lastSeen: hoursAgo(30), isGateway: true },
  { nodeId: "!jamais", lastSeen: null, isGateway: false },
];

describe("filtre « Vus »", () => {
  it("sur 24 h, masque les nodes plus anciens, passerelles comprises", () => {
    expect(visibleIds(reseau, 24)).toEqual(["!frais"]);
  });

  it("sur « tous », garde tous les nodes", () => {
    expect(visibleIds(reseau, 0)).toEqual([
      "!frais",
      "!vieux",
      "!gw-muette",
      "!jamais",
    ]);
  });
});
