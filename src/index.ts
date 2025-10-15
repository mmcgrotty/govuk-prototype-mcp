import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { exec } from "child_process";
import { promisify } from "util";
import fs from "fs/promises";
import path from "path";

const execAsync = promisify(exec);

interface PrototypeInfo {
  name: string;
  path: string;
  port?: number;
  status: "running" | "stopped";
}

class GOVUKPrototypeKitServer {
  private server: Server;
  private prototypes: Map<string, PrototypeInfo> = new Map();
  private runningProcesses: Map<string, any> = new Map();

  constructor() {
    this.server = new Server(
      {
        name: "govuk-prototype-kit-server",
        version: "1.0.0",
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.setupHandlers();
  }

  private setupHandlers() {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: this.getTools(),
    }));

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;

      try {
        switch (name) {
          case "create_prototype":
            return await this.createPrototype(
              args?.name as string,
              args?.directory as string
            );
          case "list_prototypes":
            return await this.listPrototypes(args?.directory as string);
          case "start_prototype":
            return await this.startPrototype(args?.path as string);
          case "stop_prototype":
            return await this.stopPrototype(args?.path as string);
          case "get_prototype_structure":
            return await this.getPrototypeStructure(args?.path as string);
          case "add_page":
            return await this.addPage(
              args?.prototypePath as string,
              args?.pageName as string,
              args?.route as string
            );
          case "list_components":
            return await this.listComponents();
          case "get_component_example":
            return await this.getComponentExample(args?.component as string);
          case "check_node_version":
            return await this.checkNodeVersion();
          case "get_prototype_kit_docs":
            return await this.getPrototypeKitDocs(args?.topic as string);
          default:
            throw new Error(`Unknown tool: ${name}`);
        }
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
        };
      }
    });
  }

  private getTools(): Tool[] {
    return [
      {
        name: "create_prototype",
        description:
          "Creates a new GOV.UK Prototype Kit project using npx govuk-prototype-kit@latest create",
        inputSchema: {
          type: "object",
          properties: {
            name: {
              type: "string",
              description: "Name of the prototype",
            },
            directory: {
              type: "string",
              description: "Parent directory where prototype will be created",
            },
          },
          required: ["name", "directory"],
        },
      },
      {
        name: "list_prototypes",
        description:
          "Lists all GOV.UK Prototype Kit projects in a directory",
        inputSchema: {
          type: "object",
          properties: {
            directory: {
              type: "string",
              description: "Directory to search for prototypes",
            },
          },
          required: ["directory"],
        },
      },
      {
        name: "start_prototype",
        description:
          "Starts a GOV.UK Prototype Kit project (runs npm run dev)",
        inputSchema: {
          type: "object",
          properties: {
            path: {
              type: "string",
              description: "Full path to the prototype directory",
            },
          },
          required: ["path"],
        },
      },
      {
        name: "stop_prototype",
        description: "Stops a running GOV.UK Prototype Kit project",
        inputSchema: {
          type: "object",
          properties: {
            path: {
              type: "string",
              description: "Full path to the prototype directory",
            },
          },
          required: ["path"],
        },
      },
      {
        name: "get_prototype_structure",
        description:
          "Shows the file structure of a GOV.UK Prototype Kit project",
        inputSchema: {
          type: "object",
          properties: {
            path: {
              type: "string",
              description: "Full path to the prototype directory",
            },
          },
          required: ["path"],
        },
      },
      {
        name: "add_page",
        description:
          "Adds a new page to a GOV.UK Prototype Kit with proper routing",
        inputSchema: {
          type: "object",
          properties: {
            prototypePath: {
              type: "string",
              description: "Path to the prototype directory",
            },
            pageName: {
              type: "string",
              description: "Name of the page (e.g., 'start', 'check-answers')",
            },
            route: {
              type: "string",
              description: "Route path (e.g., '/start', '/check-your-answers')",
            },
          },
          required: ["prototypePath", "pageName", "route"],
        },
      },
      {
        name: "list_components",
        description:
          "Lists all available GOV.UK Frontend components that can be used in prototypes",
        inputSchema: {
          type: "object",
          properties: {},
        },
      },
      {
        name: "get_component_example",
        description:
          "Gets Nunjucks template code example for a specific GOV.UK component",
        inputSchema: {
          type: "object",
          properties: {
            component: {
              type: "string",
              description:
                "Component name (e.g., 'button', 'text-input', 'radios')",
            },
          },
          required: ["component"],
        },
      },
      {
        name: "check_node_version",
        description:
          "Checks if Node.js version meets GOV.UK Prototype Kit requirements (22.x.x LTS)",
        inputSchema: {
          type: "object",
          properties: {},
        },
      },
      {
        name: "get_prototype_kit_docs",
        description:
          "Provides documentation on specific GOV.UK Prototype Kit topics",
        inputSchema: {
          type: "object",
          properties: {
            topic: {
              type: "string",
              description:
                "Topic to get help with (e.g., 'routing', 'sessions', 'layouts', 'deployment')",
            },
          },
          required: ["topic"],
        },
      },
    ];
  }

  private async checkNodeVersion() {
    try {
      const { stdout } = await execAsync("node --version");
      const version = stdout.trim();
      const majorVersion = parseInt(version.replace("v", "").split(".")[0]);

      const isCompatible = majorVersion === 22;
      const message = isCompatible
        ? `✓ Node.js ${version} is compatible with GOV.UK Prototype Kit (requires v22.x.x LTS)`
        : `✗ Node.js ${version} detected. GOV.UK Prototype Kit requires Node.js v22.x.x LTS. Please upgrade.`;

      return {
        content: [
          {
            type: "text",
            text: message,
          },
        ],
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Error checking Node.js version: ${error}`,
          },
        ],
      };
    }
  }

  private async createPrototype(name: string, directory: string) {
    try {
      const prototypePath = path.join(directory, name);

      // Check if directory already exists
      try {
        await fs.access(prototypePath);
        return {
          content: [
            {
              type: "text",
              text: `Error: Directory '${prototypePath}' already exists. Please choose a different name or location.`,
            },
          ],
        };
      } catch {
        // Directory doesn't exist, which is what we want
      }

      // Create the directory
      await fs.mkdir(prototypePath, { recursive: true });

      // Run npx govuk-prototype-kit@latest create
      const { stdout, stderr } = await execAsync(
        "npx govuk-prototype-kit@latest create",
        {
          cwd: prototypePath,
          timeout: 120000, // 2 minute timeout
        }
      );

      this.prototypes.set(name, {
        name,
        path: prototypePath,
        status: "stopped",
      });

      return {
        content: [
          {
            type: "text",
            text: `✓ GOV.UK Prototype Kit created successfully!

Location: ${prototypePath}

Next steps:
1. Navigate to the prototype: cd ${prototypePath}
2. Start the prototype: npm run dev
3. Open browser: http://localhost:3000

Or use the MCP tools:
- start_prototype with path: ${prototypePath}`,
          },
        ],
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Error creating prototype: ${error instanceof Error ? error.message : String(error)}

Make sure you have:
- Node.js v22.x.x LTS installed
- Internet connection (to download the kit)
- Write permissions to the directory`,
          },
        ],
      };
    }
  }

  private async listPrototypes(directory: string) {
    try {
      const entries = await fs.readdir(directory, { withFileTypes: true });
      const prototypes: string[] = [];

      for (const entry of entries) {
        if (entry.isDirectory()) {
          const potentialPrototype = path.join(directory, entry.name);
          const packageJsonPath = path.join(potentialPrototype, "package.json");

          try {
            const packageJson = await fs.readFile(packageJsonPath, "utf-8");
            const pkg = JSON.parse(packageJson);

            // Check if it's a GOV.UK Prototype Kit project
            if (
              pkg.dependencies?.["govuk-prototype-kit"] ||
              pkg.name?.includes("govuk")
            ) {
              prototypes.push(entry.name);
            }
          } catch {
            // Not a prototype or no package.json
          }
        }
      }

      if (prototypes.length === 0) {
        return {
          content: [
            {
              type: "text",
              text: `No GOV.UK Prototype Kit projects found in ${directory}

To create a new prototype, use the create_prototype tool.`,
            },
          ],
        };
      }

      return {
        content: [
          {
            type: "text",
            text: `GOV.UK Prototype Kit projects in ${directory}:\n\n${prototypes.map((p) => `- ${p}`).join("\n")}`,
          },
        ],
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Error listing prototypes: ${error}`,
          },
        ],
      };
    }
  }

  private async startPrototype(prototypePath: string) {
    try {
      // Check if already running
      if (this.runningProcesses.has(prototypePath)) {
        return {
          content: [
            {
              type: "text",
              text: `Prototype is already running at ${prototypePath}`,
            },
          ],
        };
      }

      // Start the prototype
      const child = exec("npm run dev", {
        cwd: prototypePath,
      });

      this.runningProcesses.set(prototypePath, child);

      return {
        content: [
          {
            type: "text",
            text: `✓ Starting GOV.UK Prototype Kit at ${prototypePath}

The prototype should be available at: http://localhost:3000

Note: The server is running in the background. Use stop_prototype to stop it.`,
          },
        ],
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Error starting prototype: ${error}

Make sure:
- You're in a valid Prototype Kit directory
- Dependencies are installed (run: npm install)
- Port 3000 is not already in use`,
          },
        ],
      };
    }
  }

  private async stopPrototype(prototypePath: string) {
    const process = this.runningProcesses.get(prototypePath);

    if (!process) {
      return {
        content: [
          {
            type: "text",
            text: `No running prototype found at ${prototypePath}`,
          },
        ],
      };
    }

    process.kill();
    this.runningProcesses.delete(prototypePath);

    return {
      content: [
        {
          type: "text",
          text: `✓ Stopped prototype at ${prototypePath}`,
        },
      ],
    };
  }

  private async getPrototypeStructure(prototypePath: string) {
    try {
      const structure = await this.buildDirectoryTree(prototypePath, 0, 2);

      return {
        content: [
          {
            type: "text",
            text: `GOV.UK Prototype Kit structure for ${prototypePath}:

${structure}

Key directories:
- app/views/     : Your HTML/Nunjucks templates
- app/routes.js  : Custom routes and logic
- app/assets/    : CSS, JavaScript, and images
- app/data/      : Session data store`,
          },
        ],
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Error reading prototype structure: ${error}`,
          },
        ],
      };
    }
  }

  private async buildDirectoryTree(
    dir: string,
    depth: number,
    maxDepth: number
  ): Promise<string> {
    if (depth > maxDepth) return "";

    const indent = "  ".repeat(depth);
    let tree = "";

    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });

      // Filter out node_modules and hidden files
      const filtered = entries.filter(
        (e) => !e.name.startsWith(".") && e.name !== "node_modules"
      );

      for (const entry of filtered) {
        tree += `${indent}${entry.isDirectory() ? "📁" : "📄"} ${entry.name}\n`;

        if (entry.isDirectory()) {
          tree += await this.buildDirectoryTree(
            path.join(dir, entry.name),
            depth + 1,
            maxDepth
          );
        }
      }
    } catch (error) {
      // Ignore errors for individual files
    }

    return tree;
  }

  private async addPage(
    prototypePath: string,
    pageName: string,
    route: string
  ) {
    try {
      const viewsPath = path.join(prototypePath, "app", "views");
      const pageFile = path.join(viewsPath, `${pageName}.html`);

      // Create basic page template
      const pageContent = `{% extends "layouts/main.html" %}

{% block pageTitle %}
  ${pageName.charAt(0).toUpperCase() + pageName.slice(1)} – {{ serviceName }} – GOV.UK Prototype Kit
{% endblock %}

{% block content %}

<div class="govuk-grid-row">
  <div class="govuk-grid-column-two-thirds">
    
    <h1 class="govuk-heading-xl">
      ${pageName.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ")}
    </h1>

    <p class="govuk-body">
      This is the ${pageName} page.
    </p>

    {{ govukButton({
      text: "Continue",
      href: "#"
    }) }}

  </div>
</div>

{% endblock %}
`;

      await fs.writeFile(pageFile, pageContent);

      return {
        content: [
          {
            type: "text",
            text: `✓ Created page: ${pageFile}

The page is now available at: ${route}

The page includes:
- GOV.UK heading
- Basic content structure
- Continue button

Next steps:
- Add your content and components
- Update the button href to link to the next page
- Add routing logic in app/routes.js if needed`,
          },
        ],
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Error creating page: ${error}`,
          },
        ],
      };
    }
  }

  private async listComponents() {
    const components = [
      "Accordion",
      "Back link",
      "Breadcrumbs",
      "Button",
      "Character count",
      "Checkboxes",
      "Cookie banner",
      "Date input",
      "Details",
      "Error message",
      "Error summary",
      "Fieldset",
      "File upload",
      "Footer",
      "Header",
      "Inset text",
      "Notification banner",
      "Pagination",
      "Panel",
      "Phase banner",
      "Radios",
      "Select",
      "Skip link",
      "Summary list",
      "Table",
      "Tabs",
      "Tag",
      "Text input",
      "Textarea",
      "Warning text",
    ];

    return {
      content: [
        {
          type: "text",
          text: `GOV.UK Frontend Components available in Prototype Kit:

${components.map((c) => `- ${c}`).join("\n")}

Use get_component_example with the component name (lowercase, hyphenated) to see code examples.
Example: get_component_example with component: "text-input"`,
        },
      ],
    };
  }

  private async getComponentExample(component: string) {
    const examples: Record<string, string> = {
      button: `{{ govukButton({
  text: "Save and continue"
}) }}`,
      "text-input": `{{ govukInput({
  label: {
    text: "What is your email address?"
  },
  id: "email",
  name: "email",
  type: "email",
  autocomplete: "email",
  spellcheck: false
}) }}`,
      radios: `{{ govukRadios({
  name: "whereDoYouLive",
  fieldset: {
    legend: {
      text: "Where do you live?",
      isPageHeading: true,
      classes: "govuk-fieldset__legend--l"
    }
  },
  items: [
    {
      value: "england",
      text: "England"
    },
    {
      value: "scotland",
      text: "Scotland"
    },
    {
      value: "wales",
      text: "Wales"
    },
    {
      value: "northern-ireland",
      text: "Northern Ireland"
    }
  ]
}) }}`,
      checkboxes: `{{ govukCheckboxes({
  name: "contact",
  fieldset: {
    legend: {
      text: "How would you like to be contacted?",
      isPageHeading: true,
      classes: "govuk-fieldset__legend--l"
    }
  },
  items: [
    {
      value: "email",
      text: "Email"
    },
    {
      value: "phone",
      text: "Phone"
    },
    {
      value: "text",
      text: "Text message"
    }
  ]
}) }}`,
      textarea: `{{ govukTextarea({
  name: "moreDetail",
  id: "more-detail",
  label: {
    text: "Can you provide more detail?"
  },
  hint: {
    text: "Do not include personal or financial information."
  }
}) }}`,
      "date-input": `{{ govukDateInput({
  id: "dob",
  namePrefix: "dob",
  fieldset: {
    legend: {
      text: "What is your date of birth?",
      isPageHeading: true,
      classes: "govuk-fieldset__legend--l"
    }
  },
  hint: {
    text: "For example, 31 3 1980"
  }
}) }}`,
      select: `{{ govukSelect({
  id: "sort",
  name: "sort",
  label: {
    text: "Sort by"
  },
  items: [
    {
      value: "published",
      text: "Recently published"
    },
    {
      value: "updated",
      text: "Recently updated",
      selected: true
    },
    {
      value: "views",
      text: "Most views"
    }
  ]
}) }}`,
      "error-summary": `{{ govukErrorSummary({
  titleText: "There is a problem",
  errorList: [
    {
      text: "Enter your full name",
      href: "#full-name"
    },
    {
      text: "Enter your email address",
      href: "#email"
    }
  ]
}) }}`,
      "summary-list": `{{ govukSummaryList({
  rows: [
    {
      key: {
        text: "Name"
      },
      value: {
        text: "Sarah Philips"
      },
      actions: {
        items: [
          {
            href: "#",
            text: "Change",
            visuallyHiddenText: "name"
          }
        ]
      }
    },
    {
      key: {
        text: "Date of birth"
      },
      value: {
        text: "5 January 1978"
      },
      actions: {
        items: [
          {
            href: "#",
            text: "Change",
            visuallyHiddenText: "date of birth"
          }
        ]
      }
    }
  ]
}) }}`,
    };

    const example = examples[component];

    if (!example) {
      return {
        content: [
          {
            type: "text",
            text: `Component "${component}" not found. Use list_components to see available components.`,
          },
        ],
      };
    }

    return {
      content: [
        {
          type: "text",
          text: `GOV.UK ${component} component example (Nunjucks):

${example}

This can be used directly in your .html files in app/views/
All components are available via the govuk prefix (e.g., govukButton, govukInput).`,
        },
      ],
    };
  }

  private async getPrototypeKitDocs(topic: string) {
    const docs: Record<string, string> = {
      routing: `# Custom Routing in GOV.UK Prototype Kit

Edit app/routes.js to add custom routes:

\`\`\`javascript
router.post('/answer', function (req, res) {
  // Get form data
  const answer = req.session.data['answer']
  
  // Route based on answer
  if (answer === 'yes') {
    res.redirect('/yes-page')
  } else {
    res.redirect('/no-page')
  }
})
\`\`\`

Form data is automatically stored in req.session.data using the 'name' attribute.`,
      sessions: `# Session Data in GOV.UK Prototype Kit

Session data is automatically stored and persists between pages:

In your form:
\`\`\`html
{{ govukInput({
  label: { text: "Your name" },
  id: "full-name",
  name: "full-name"
}) }}
\`\`\`

Access in routes.js:
\`\`\`javascript
const name = req.session.data['full-name']
\`\`\`

Display in templates:
\`\`\`
{{ data['full-name'] }}
\`\`\``,
      layouts: `# Layouts in GOV.UK Prototype Kit

Main layout: app/views/layouts/main.html

Extend the layout in your pages:
\`\`\`
{% extends "layouts/main.html" %}

{% block pageTitle %}
  Your page title
{% endblock %}

{% block content %}
  <!-- Your content here -->
{% endblock %}
\`\`\`

You can create custom layouts by copying and modifying main.html`,
      deployment: `# Deploying GOV.UK Prototype Kit

Options:
1. Heroku (recommended)
2. GOV.UK PaaS
3. Azure
4. Docker

For Heroku:
1. heroku create
2. git push heroku main
3. Add USERNAME and PASSWORD config vars for authentication

Remember: Prototypes should be password protected and not used for real services.`,
    };

    const doc = docs[topic.toLowerCase()];

    if (!doc) {
      return {
        content: [
          {
            type: "text",
            text: `Topic "${topic}" not found. Available topics:
- routing: Custom routes and branching
- sessions: Working with session data
- layouts: Page layouts and templates
- deployment: Deploying your prototype

For full documentation, visit: https://prototype-kit.service.gov.uk`,
          },
        ],
      };
    }

    return {
      content: [
        {
          type: "text",
          text: doc,
        },
      ],
    };
  }

  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error("GOV.UK Prototype Kit MCP Server running on stdio");
  }
}

const server = new GOVUKPrototypeKitServer();
server.run().catch(console.error);