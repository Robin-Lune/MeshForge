// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const useMapController = vi.fn((props: { filters: { sinceH: number } }) => {
  void props;
  return { roleOptions: [], coverageError: false };
});

vi.mock("maplibre-gl/dist/maplibre-gl.css", () => ({}));
vi.mock("@/components/map/useMapController", () => ({
  useMapController: (props: { filters: { sinceH: number } }) =>
    useMapController(props),
}));

const { default: MapView } = await import("./MapView");

const lastSinceH = () => useMapController.mock.lastCall![0].filters.sinceH;
// Le menu « Vus » existe en deux versions (mobile et bureau) : on les
// reconnaît à l'option 30 j, propre à ce menu.
const sinceSelects = () =>
  (screen.getAllByRole("combobox") as HTMLSelectElement[]).filter((select) =>
    [...select.options].some((option) => option.value === "720"),
  );

beforeEach(() => {
  useMapController.mockClear();
});

describe("période « Vus »", () => {
  it("n'affiche par défaut que les nodes vus depuis 24 h", () => {
    render(<MapView bounds={null} minZoom={8} />);

    expect(lastSinceH()).toBe(24);
    expect(sinceSelects().map((select) => select.value)).toEqual(["24", "24"]);
  });

  it("revient à tous les nodes depuis le menu", () => {
    render(<MapView bounds={null} minZoom={8} />);

    fireEvent.change(sinceSelects()[1], { target: { value: "0" } });

    expect(lastSinceH()).toBe(0);
    expect(sinceSelects().map((select) => select.value)).toEqual(["0", "0"]);
  });
});
