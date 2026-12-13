// The <option>s for a "code characters" select, in the shared order (numbers, small letters, capitals).

import { CODE_FORMATS } from "./codeDefaults";

export function CodeFormatOptions() {
  return (
    <>
      {CODE_FORMATS.map((f) => (
        <option key={f.value} value={f.value}>
          {f.label}
        </option>
      ))}
    </>
  );
}
