import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { SearchableCombobox } from "./searchable-combobox";

const courses = [
  {
    value: "course-6ethacking",
    label: "6ETHACKING — Ethical Hacking",
    searchText: "6ETHACKING Ethical Hacking",
  },
  {
    value: "course-6iotsec",
    label: "6IOTSEC — IoT Security",
    searchText: "6IOTSEC IoT Security",
  },
  {
    value: "course-6adet",
    label: "2292 — 6ADET",
    searchText: "2292 6ADET",
  },
];

function hiddenValue(container: HTMLElement) {
  const input = container.querySelector<HTMLInputElement>('input[name="courseId"]');
  if (!input) throw new Error("hidden courseId input missing");
  return input.value;
}

describe("SearchableCombobox", () => {
  it("searches by course code", async () => {
    const user = userEvent.setup();
    render(<SearchableCombobox label="Associated Course" name="courseId" options={courses} />);
    const combobox = screen.getByRole("combobox", { name: "Associated Course" });
    await user.click(combobox);
    await user.type(combobox, "6ETHACKING");
    expect(screen.getByRole("option", { name: /6ETHACKING — Ethical Hacking/ })).toBeVisible();
    expect(screen.queryByRole("option", { name: /IoT Security/ })).toBeNull();
  });

  it("searches by course title and partial keywords case-insensitively", async () => {
    const user = userEvent.setup();
    render(<SearchableCombobox label="Associated Course" name="courseId" options={courses} />);
    const combobox = screen.getByRole("combobox", { name: "Associated Course" });
    await user.click(combobox);
    await user.type(combobox, "ETHICAL");
    expect(screen.getByRole("option", { name: /6ETHACKING — Ethical Hacking/ })).toBeVisible();
    await user.clear(combobox);
    await user.type(combobox, "iot");
    expect(screen.getByRole("option", { name: /6IOTSEC — IoT Security/ })).toBeVisible();
    expect(screen.queryByRole("option", { name: /6ETHACKING/ })).toBeNull();
  });

  it("shows a no-results message", async () => {
    const user = userEvent.setup();
    render(<SearchableCombobox label="Associated Course" name="courseId" options={courses} />);
    const combobox = screen.getByRole("combobox", { name: "Associated Course" });
    await user.click(combobox);
    await user.type(combobox, "does-not-exist");
    expect(screen.getByText("No matching results.")).toBeVisible();
  });

  it("selects with the keyboard and persists the value in the form", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <SearchableCombobox label="Associated Course" name="courseId" options={courses} />,
    );
    const combobox = screen.getByRole("combobox", { name: "Associated Course" });
    await user.click(combobox);
    await user.type(combobox, "ethical");
    await user.keyboard("{Enter}");
    expect(hiddenValue(container)).toBe("course-6ethacking");
    expect(combobox).toHaveValue("6ETHACKING — Ethical Hacking");
  });

  it("navigates options with arrow keys", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <SearchableCombobox label="Associated Course" name="courseId" options={courses} />,
    );
    const combobox = screen.getByRole("combobox", { name: "Associated Course" });
    await user.click(combobox);
    await user.keyboard("{ArrowDown}{Enter}");
    expect(hiddenValue(container)).toBe("course-6iotsec");
  });

  it("prevents duplicate options", async () => {
    const user = userEvent.setup();
    render(
      <SearchableCombobox
        label="Associated Course"
        name="courseId"
        options={[...courses, courses[0]!]}
      />,
    );
    const combobox = screen.getByRole("combobox", { name: "Associated Course" });
    await user.click(combobox);
    await user.type(combobox, "6ETHACKING");
    expect(screen.getAllByRole("option", { name: /6ETHACKING — Ethical Hacking/ })).toHaveLength(1);
  });

  it("preserves a selected value and exposes long titles without truncation", () => {
    const longTitle = `${"A".repeat(120)} — long title`;
    const { container } = render(
      <SearchableCombobox
        defaultValue="course-long"
        label="Associated Course"
        name="courseId"
        options={[{ value: "course-long", label: longTitle }]}
      />,
    );
    const combobox = screen.getByRole("combobox", { name: "Associated Course" });
    expect(combobox).toHaveValue(longTitle);
    expect(hiddenValue(container)).toBe("course-long");
  });

  it("clears an optional selection", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <SearchableCombobox
        defaultValue="course-6ethacking"
        label="Associated Course"
        name="courseId"
        optional
        options={courses}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Clear associated course" }));
    expect(hiddenValue(container)).toBe("");
  });
});
