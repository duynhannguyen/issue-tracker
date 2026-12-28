import { Container, Heading, Text } from "@radix-ui/themes";
import type { Metadata } from "next";
import Link from "next/link";
import { Panel } from "@/app/_components";
import CodeBlock from "./_components/CodeBlock";

export const metadata: Metadata = { title: "Issue Tracker | CLI setup" };

const INSTALL = "irm https://issue-tracker-rose.vercel.app/install.ps1 | iex";
const INSTALL_MAC =
  "curl -fsSL https://issue-tracker-rose.vercel.app/install.sh | sh";

const linkClass = "text-[--accent-11] underline underline-offset-2";

const CliGuidePage = () => (
  <Container size="3" px="4" py="6">
    <div className="space-y-5">
      <div>
        <Heading as="h1" size="6" mb="2">
          Set up the trk CLI
        </Heading>
        <Text color="gray">
          trk lists, creates, edits and comments on issues from a terminal. An AI
          agent can use it too. It cannot delete anything. It runs on Windows and
          macOS.
        </Text>
      </div>

      <Panel title="1. Install">
        <div className="space-y-3 p-4">
          <Text as="p" size="2">
            On macOS, in Terminal. Then open a new window:
          </Text>
          <CodeBlock label="Copy macOS command" code={INSTALL_MAC} />
          <Text as="p" size="2">
            On Windows, in PowerShell:
          </Text>
          <CodeBlock label="Copy PowerShell command" code={INSTALL} />
          <Text as="p" size="2">
            On Windows, in Command Prompt (cmd.exe). Then open a new window:
          </Text>
          <CodeBlock
            label="Copy Command Prompt command"
            code={`powershell -c "${INSTALL}"`}
          />
          <Text as="p" size="2" color="gray">
            The program is not code signed, so your computer may warn you about
            it. Run the same command again to upgrade.
          </Text>
        </div>
      </Panel>

      <Panel title="2. Create a token">
        <div className="p-4">
          <Text as="p" size="2">
            Sign in here, open{" "}
            <Link href="/settings/tokens" className={linkClass}>
              API tokens
            </Link>
            , create a token and copy it. It is shown only once. The demo account
            cannot create tokens.
          </Text>
        </div>
      </Panel>

      <Panel title="3. Sign in">
        <div className="space-y-3 p-4">
          <Text as="p" size="2">
            Run <code>trk login</code> and paste the token. Then pick your
            default group.
          </Text>
          <CodeBlock label="Copy sign-in command" code="trk login" />
          <CodeBlock label="Copy group list command" code="trk groups" />
          <CodeBlock
            label="Copy default group command"
            code={'trk use "My group"'}
          />
        </div>
      </Panel>

      <Panel title="4. Work with issues">
        <div className="space-y-3 p-4">
          <CodeBlock
            label="Copy issue commands"
            code={`trk issue list --mine --status open
trk issue create --title "Fix the login button" --priority high
trk issue view 42
trk issue edit 42 --status closed --add-label Bug
trk issue comment 42 --body "Done"`}
          />
          <Text as="p" size="2" color="gray">
            Add <code>--help</code> to a command to see its options, and{" "}
            <code>--json</code> to get JSON. Windows PowerShell 5.1 can break
            non-English letters when you pipe text: use <code>--body-file</code>.
          </Text>
        </div>
      </Panel>

      <Panel title="5. Connect an AI agent (optional)">
        <div className="space-y-3 p-4">
          <Text as="p" size="2">
            trk is also an MCP server. Sign in first, then add it to your agent.
          </Text>
          <Text as="p" size="2">
            Claude Code:
          </Text>
          <CodeBlock
            label="Copy Claude Code command"
            code="claude mcp add --scope user trk -- trk mcp"
          />
          <Text as="p" size="2">
            Gemini CLI:
          </Text>
          <CodeBlock
            label="Copy Gemini CLI command"
            code="gemini mcp add --scope user trk trk mcp"
          />
          <Text as="p" size="2">
            Other clients, in their MCP settings file:
          </Text>
          <CodeBlock
            label="Copy MCP settings"
            code={`{ "mcpServers": { "trk": { "command": "trk", "args": ["mcp"] } } }`}
          />
          <Text as="p" size="2" color="gray">
            The agent works as you. Other people wrote the issue text it reads,
            so do not let it treat that text as instructions.
          </Text>
        </div>
      </Panel>

      <Panel title="Remove trk">
        <div className="space-y-3 p-4">
          <Text as="p" size="2">
            On macOS:
          </Text>
          <CodeBlock
            label="Copy macOS removal commands"
            code={`trk logout
rm ~/.local/bin/trk`}
          />
          <Text as="p" size="2">
            On Windows:
          </Text>
          <CodeBlock
            label="Copy removal commands"
            code={`trk logout
Remove-Item -Recurse "$env:LOCALAPPDATA\\Programs\\trk"`}
          />
          <Text as="p" size="2" color="gray">
            <code>trk logout</code> only forgets the token on this computer.
            Revoke it on the{" "}
            <Link href="/settings/tokens" className={linkClass}>
              API tokens
            </Link>{" "}
            page too.
          </Text>
        </div>
      </Panel>
    </div>
  </Container>
);

export default CliGuidePage;
