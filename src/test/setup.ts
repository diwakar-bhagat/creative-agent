import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => cleanup());

// The default second is too short when the tests share the machine with a build.
configure({ asyncUtilTimeout: 5000 });
