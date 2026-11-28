// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MessageComposer } from "./message-composer";
afterEach(cleanup);
it("keeps the input focused through a reply and returns focus after clicking Send", () => {
  const props = { value: "Details", pending: false, onChange: vi.fn(), onSubmit: vi.fn() };
  const { rerender } = render(<MessageComposer {...props} />);
  const input = screen.getByLabelText("Message");
  screen.getByRole("button", { name: "Send message" }).focus();
  rerender(<MessageComposer {...props} pending />);
  rerender(<MessageComposer {...props} value="" />);
  expect(input).toHaveFocus();
});
it("grows to fit wrapped text and resets after sending", () => {
  const props = { value: "", pending: false, onChange: vi.fn(), onSubmit: vi.fn() };
  const { rerender } = render(<MessageComposer {...props} />);
  const input = screen.getByLabelText("Message");
  Object.defineProperty(input, "scrollHeight", { configurable: true, value: 110 });
  rerender(<MessageComposer {...props} value="Several wrapped lines of case details" />);
  expect(input).toHaveStyle({ height: "110px" });
  Object.defineProperty(input, "scrollHeight", { configurable: true, value: 59 });
  rerender(<MessageComposer {...props} />);
  expect(input).toHaveStyle({ height: "59px" });
});
it("does not submit while attachments are uploading or when composing an IME character", () => {
  const onSubmit = vi.fn();
  const props = { value: "Details", pending: false, onChange: vi.fn(), onSubmit };
  const { rerender } = render(<MessageComposer {...props} blocked />);
  fireEvent.keyDown(screen.getByLabelText("Message"), { key: "Enter" });
  expect(onSubmit).not.toHaveBeenCalled();
  rerender(<MessageComposer {...props} />);
  fireEvent.keyDown(screen.getByLabelText("Message"), { key: "Enter", isComposing: true });
  expect(onSubmit).not.toHaveBeenCalled();
});
