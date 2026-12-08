import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { CourseCombobox } from "./course-combobox";

const courses = [
  { id: "course-1", code: "6DASALGO", title: "Data Structures and Algorithms" },
  { id: "course-2", code: "6BLOCKTECH", title: "Blockchain Technology" },
];

describe("CourseCombobox", () => {
  it("searches by code and title and populates the selected course title", async () => {
    const user = userEvent.setup();
    render(
      <form>
        <CourseCombobox
          courses={courses}
          emptyMessage="Course not found. Contact the Administrator to add it to the Course Catalog."
          label="Course Code"
          name="courseId"
          required
          syncInputNames={["title"]}
        />
        <input aria-label="Course Title" name="title" readOnly />
      </form>,
    );

    const combobox = screen.getByRole("combobox", { name: "Course Code" });
    await user.click(combobox);
    await user.type(combobox, "block");
    expect(
      screen.getByRole("option", { name: "6BLOCKTECH — Blockchain Technology" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("option", { name: "6BLOCKTECH — Blockchain Technology" }));

    expect(combobox).toHaveValue("6BLOCKTECH — Blockchain Technology");
    expect(screen.getByLabelText("Course Title")).toHaveValue("Blockchain Technology");
    const data = new FormData(document.querySelector("form")!);
    expect(data.get("courseId")).toBe("course-2");
    expect(data.get("title")).toBe("Blockchain Technology");
  });

  it("shows the administrator guidance when no course matches", async () => {
    const user = userEvent.setup();
    render(
      <form>
        <CourseCombobox
          courses={courses}
          emptyMessage="Course not found. Contact the Administrator to add it to the Course Catalog."
          label="Course Code"
        />
      </form>,
    );

    const combobox = screen.getByRole("combobox", { name: "Course Code" });
    await user.click(combobox);
    await user.type(combobox, "missing-course");

    expect(
      screen.getByText(
        "Course not found. Contact the Administrator to add it to the Course Catalog.",
      ),
    ).toBeInTheDocument();
  });
});
