import { config } from "dotenv";

// Tests always run against dabba_test, never dabba_dev — keeps test runs
// from touching data a developer is looking at locally.
config({ path: ".env.test", override: true });
