import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { ACADEMIC_YEAR_MESSAGE, ACADEMIC_YEAR_PATTERN } from "@/modules/classes/academic-year";

import { AcademicYearField } from "./academic-year-field";

function academicYearInput() {
  return screen.getByLabelText("Academic Year") as HTMLInputElement;
}

describe("AcademicYearField", () => {
  it("renders a browser pattern that accepts 2026-2027", () => {
    render(<AcademicYearField />);

    const input = academicYearInput();
    expect(input.pattern).toBe(ACADEMIC_YEAR_PATTERN);
    expect(input.pattern).not.toContain("\\\\");
    expect(new RegExp(input.pattern).test("2026-2027")).toBe(true);
    expect(new RegExp(input.pattern).test("2026\u20132027")).toBe(true);
    expect(input.validity.customError).toBe(false);
  });

  it("normalizes en dash and whitespace separators on blur", async () => {
    const user = userEvent.setup();
    render(<AcademicYearField />);

    const input = academicYearInput();
    await user.type(input, "2026\u20132027");
    await user.tab();

    expect(input).toHaveValue("2026-2027");
    expect(input.validationMessage).toBe("");
  });

  it("shows the shared message and marks the field invalid for nonconsecutive years", async () => {
    const user = userEvent.setup();
    render(<AcademicYearField />);

    const input = academicYearInput();
    await user.type(input, "2026-2028");

    expect(await screen.findByText(ACADEMIC_YEAR_MESSAGE)).toBeInTheDocument();
    await waitFor(() => expect(input.validationMessage).toBe(ACADEMIC_YEAR_MESSAGE));
    expect(input).toHaveAttribute("aria-invalid", "true");
  });

  it("clears the error after the value is corrected", async () => {
    const user = userEvent.setup();
    render(<AcademicYearField />);

    const input = academicYearInput();
    await user.type(input, "2027-2026");
    expect(await screen.findByText(ACADEMIC_YEAR_MESSAGE)).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, "2026-2027");

    await waitFor(() => expect(input.validationMessage).toBe(""));
    expect(screen.queryByText(ACADEMIC_YEAR_MESSAGE)).not.toBeInTheDocument();
  });

  it("flags a prefilled historical value that cannot be normalized", () => {
    render(<AcademicYearField defaultValue="2026-2028" />);

    expect(screen.getByText(ACADEMIC_YEAR_MESSAGE)).toBeInTheDocument();
    expect(academicYearInput().validationMessage).toBe(ACADEMIC_YEAR_MESSAGE);
  });

  it("normalizes a prefilled valid en dash value without guessing", () => {
    render(<AcademicYearField defaultValue={"2026\u20132027"} />);

    expect(academicYearInput()).toHaveValue("2026-2027");
    expect(screen.queryByText(ACADEMIC_YEAR_MESSAGE)).not.toBeInTheDocument();
  });
});
