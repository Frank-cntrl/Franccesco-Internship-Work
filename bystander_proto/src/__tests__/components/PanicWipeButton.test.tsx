import { render, screen, fireEvent } from "@testing-library/react";
import { PanicWipeButton } from "../../components/PanicWipeButton";

describe("PanicWipeButton", () => {
  test("renders wipe button", () => {
    render(<PanicWipeButton onWipe={jest.fn()} />);
    expect(screen.getByRole("button", { name: /wipe/i })).toBeInTheDocument();
  });

  test("calls onWipe when clicked (no confirmation)", () => {
    const onWipe = jest.fn();
    render(<PanicWipeButton onWipe={onWipe} />);
    fireEvent.click(screen.getByRole("button"));
    expect(onWipe).toHaveBeenCalled();
  });
});
