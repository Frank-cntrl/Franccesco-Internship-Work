import { render, screen, fireEvent } from "@testing-library/react";
import { RecordButton } from "../../components/RecordButton";

describe("RecordButton", () => {
  test("renders record button", () => {
    render(<RecordButton onStart={jest.fn()} onStop={jest.fn()} isRecording={false} />);
    expect(screen.getByRole("button", { name: /record/i })).toBeInTheDocument();
  });

  test("calls onStart when clicked while not recording", () => {
    const onStart = jest.fn();
    render(<RecordButton onStart={onStart} onStop={jest.fn()} isRecording={false} />);
    fireEvent.click(screen.getByRole("button"));
    expect(onStart).toHaveBeenCalled();
  });

  test("calls onStop when clicked while recording", () => {
    const onStop = jest.fn();
    render(<RecordButton onStart={jest.fn()} onStop={onStop} isRecording={true} />);
    fireEvent.click(screen.getByRole("button"));
    expect(onStop).toHaveBeenCalled();
  });

  test("shows different text when recording", () => {
    render(<RecordButton onStart={jest.fn()} onStop={jest.fn()} isRecording={true} />);
    expect(screen.getByText(/stop/i)).toBeInTheDocument();
  });
});
