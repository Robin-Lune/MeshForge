// @vitest-environment jsdom
//
// Couvre le câblage de la fraîcheur dans le hook : tick de vieillissement, son
// nettoyage et le flux temps réel. MapLibre et les deux contrôleurs sont
// simulés — ils ont leurs propres tests.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import type { NodeMarkerController } from "./node-marker-controller";

const nodeController = {
  refreshNodes: vi.fn(),
  updateMarkers: vi.fn(),
  applyBridgeHighlight: vi.fn(),
  applyFreshness: vi.fn(),
  clearSelection: vi.fn(),
  popupIsOpen: vi.fn(() => false),
  destroy: vi.fn(),
} satisfies NodeMarkerController;

let controllerOptions: { nodes: Map<string, GeoJSON.Feature> };

vi.mock("./node-marker-controller", () => ({
  createNodeMarkerController: (options: typeof controllerOptions) => {
    controllerOptions = options;
    return nodeController;
  },
  matchesHopFilter: () => true,
}));

vi.mock("./coverage-controller", () => ({
  createCoverageController: () => ({
    load: vi.fn(),
    sync: vi.fn(),
    install: vi.fn(),
    destroy: vi.fn(),
  }),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

class FakeMap {
  private handlers: Record<string, (e?: unknown) => void> = {};
  on(event: string, cb: (e?: unknown) => void) {
    this.handlers[event] = cb;
  }
  fire(event: string, payload?: unknown) {
    this.handlers[event]?.(payload);
  }
  addControl() {}
  addSource() {}
  addLayer() {}
  getSource() {
    return { setData: () => {} };
  }
  isSourceLoaded() {
    return true;
  }
  querySourceFeatures() {
    return [];
  }
  remove() {}
}

let lastMap: FakeMap;
vi.mock("maplibre-gl", () => ({
  default: {
    Map: class {
      constructor() {
        lastMap = new FakeMap();
        return lastMap as unknown as object;
      }
    },
    NavigationControl: class {},
    Marker: class {},
    Popup: class {},
  },
}));

const { useMapController } = await import("./useMapController");

let fluxHandlers: Record<string, (e: MessageEvent) => void>;

function monter() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  return renderHook(() =>
    useMapController({
      containerRef: { current: container },
      bounds: null,
      minZoom: 8,
      filters: {
        search: "",
        role: "",
        sinceH: 0,
        hopFilter: "all",
        coverage: "off",
      },
    }),
  );
}

// Simuler MessageChannel/queueMicrotask bloque l'ordonnanceur de React : on ne
// remplace que les minuteries.
const FAUX_TIMERS = {
  toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"],
} satisfies Parameters<typeof vi.useFakeTimers>[0];

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve({ json: () => Promise.resolve([]) })),
  );
  fluxHandlers = {};
  vi.stubGlobal(
    "EventSource",
    class {
      addEventListener(type: string, cb: (e: MessageEvent) => void) {
        fluxHandlers[type] = cb;
      }
      close() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

/** Laisse les chaînes de promesses en attente se dérouler. Hors `act` :
 *  le hook ne déclenche aucun rendu React sur ces chemins, et `act` y attend
 *  indéfiniment un travail qui ne vient jamais. */
async function purger() {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}

describe("tick de vieillissement", () => {
  it("repeint à chaque minute", async () => {
    vi.useFakeTimers(FAUX_TIMERS);
    monter();
    act(() => lastMap.fire("load"));
    nodeController.applyFreshness.mockClear();

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    await purger();

    expect(nodeController.applyFreshness).toHaveBeenCalledTimes(1);
  });

  it("refiltre à chaque minute", async () => {
    // Le filtre « Vus » compare lastSeen à l'heure courante : un node qui
    // franchit la limite doit disparaître sans autre événement.
    vi.useFakeTimers(FAUX_TIMERS);
    monter();
    act(() => lastMap.fire("load"));
    await purger();
    nodeController.refreshNodes.mockClear();

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    await purger();

    expect(nodeController.refreshNodes).toHaveBeenCalledTimes(1);
  });

  it("s'arrête au démontage", async () => {
    vi.useFakeTimers(FAUX_TIMERS);
    const { unmount } = monter();
    act(() => lastMap.fire("load"));
    unmount();
    nodeController.applyFreshness.mockClear();
    nodeController.refreshNodes.mockClear();

    act(() => {
      vi.advanceTimersByTime(180_000);
    });
    await purger();

    expect(nodeController.applyFreshness).not.toHaveBeenCalled();
    expect(nodeController.refreshNodes).not.toHaveBeenCalled();
  });
});

describe("flux temps réel", () => {
  it("repeint à la réception d'un node_update", async () => {
    // La couleur d'une pastille dépend de lastSeen, que l'événement met à jour :
    // sans repeint immédiat, elle resterait fausse jusqu'au tick suivant.
    monter();
    act(() => lastMap.fire("load"));
    nodeController.applyFreshness.mockClear();

    act(() => {
      fluxHandlers.node_update({
        data: JSON.stringify({
          nodeId: "!n1",
          longName: "N1",
          shortName: "N1",
          role: "ROUTER",
          lat: -21.1,
          lon: 55.5,
          batteryPct: 90,
          lastSeen: new Date().toISOString(),
          isGateway: false,
        }),
      } as MessageEvent);
    });

    expect(nodeController.applyFreshness).toHaveBeenCalled();
  });

  it("garde la date connue quand l'événement n'en porte pas", () => {
    // Écraser par "" ferait passer au palier le plus ancien un node qui vient
    // précisément de parler.
    const vu = new Date().toISOString();
    monter();
    act(() => lastMap.fire("load"));
    const envoyer = (lastSeen: string | null) =>
      act(() => {
        fluxHandlers.node_update({
          data: JSON.stringify({
            nodeId: "!n1",
            lat: -21.1,
            lon: 55.5,
            lastSeen,
            isGateway: false,
          }),
        } as MessageEvent);
      });

    envoyer(vu);
    envoyer(null);

    const props = controllerOptions.nodes.get("!n1")?.properties;
    expect(props?.lastSeen).toBe(vu);
  });

  it("survit à une charge utile illisible", () => {
    monter();
    act(() => lastMap.fire("load"));
    expect(() =>
      act(() => fluxHandlers.node_update({ data: "{" } as MessageEvent)),
    ).not.toThrow();
  });
});
