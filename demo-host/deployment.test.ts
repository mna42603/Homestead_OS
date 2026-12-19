// @ts-nocheck
import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import YAML from "yaml";

describe("NAS demo deployment contract",()=>{
  it("publishes no host port and isolates the gateway behind cloudflared",async()=>{
    const compose=YAML.parse(await readFile("deploy/demo/compose.yaml","utf8"));
    expect(compose.services.gateway.ports).toBeUndefined();
    expect(compose.services.gateway.networks).toEqual(["demo_origin","github_egress"]);
    expect(compose.services.gateway.secrets).toEqual(["owner_identity_digests","github_issue_token"]);
    expect(compose.secrets.owner_identity_digests.file).toContain("DEMO_OWNER_ALLOWLIST_FILE");
    expect(compose.secrets.github_issue_token.file).toContain("DEMO_GITHUB_TOKEN_FILE");
    expect(compose.services.tunnel.networks).not.toContain("github_egress");
    expect(compose.networks.demo_origin.internal).toBe(true);
    expect(compose.services.tunnel.networks).toContain("tunnel_egress");
    expect(compose.services.tunnel.command).toContain("--token-file /run/secrets/cloudflare_tunnel_token");
    expect(compose.services.tunnel.command).not.toContain("--token ");
    expect(compose.services.tunnel.secrets).toEqual(["cloudflare_tunnel_token"]);
    expect(JSON.stringify(compose)).not.toMatch(/5173|4173|core-api|sqlite|smb|ssh/i);
    expect(compose.services.gateway.environment.DEMO_FEEDBACK_PATH).toBe("/data/feedback");
    expect(compose.services.gateway.environment.DEMO_OWNER_ALLOWLIST_PATH).toBe("/run/secrets/owner_identity_digests");
    expect(compose.services.gateway.environment.DEMO_GITHUB_TOKEN_PATH).toBe("/run/secrets/github_issue_token");
    expect(compose.services.gateway.environment.DEMO_SESSION_MINUTES).toContain("480");
    expect(compose.services.gateway.volumes).toContain("./data:/data");
  });
  it("contains no committed tunnel secret and uses the dedicated origin",async()=>{
    const example=await readFile("deploy/demo/.env.example","utf8");
    expect(example).toContain("https://demo.havencreekfamilyfarm.com");
    expect(example).toContain("CLOUDFLARE_TUNNEL_TOKEN_FILE=");
    expect(example).not.toContain("CLOUDFLARE_TUNNEL_TOKEN=");
    const files=await Promise.all(["deploy/demo/compose.yaml","deploy/demo/.env.example","deploy/demo/README.md","deploy/demo/provider-disclosure.json","deploy/demo/github-provider-disclosure.json"].map((path)=>readFile(path,"utf8")));
    const dockerignore=await readFile(".dockerignore","utf8");
    expect(dockerignore).toContain("demo-host/data");
    expect(dockerignore).toContain("deploy/demo/.env");
    expect(files.join("\n")).not.toMatch(/eyJ[a-zA-Z0-9_-]{30,}|CF-Access-Client-Secret:/);
  });
  it("builds versioned static output rather than a Vite development server",async()=>{
    const dockerfile=await readFile("demo-host/Dockerfile","utf8");
    const example=await readFile("deploy/demo/.env.example","utf8");
    expect(dockerfile).toContain("build:demo:hosted");
    expect(dockerfile).toContain('CMD ["node","server.mjs"]');
    expect(example).toContain("cloudflare/cloudflared:2026.7.2");
    expect(example).not.toContain("cloudflare/cloudflared:latest");
    expect(dockerfile).not.toContain("vite --host");
  });
  it("records the approved provider disclosure without demo operational data",async()=>{
    const disclosure=JSON.parse(await readFile("deploy/demo/provider-disclosure.json","utf8"));
    expect(disclosure).toMatchObject({provider:"Cloudflare",approved:true,connection:{inboundPortsRequired:false,publicHomeIpRequired:false,dedicatedOrigin:"https://demo.havencreekfamilyfarm.com"}});
    expect(disclosure.dataSent).toContain("tester email address used for Access authentication");
    expect(disclosure.dataNotSent.join(" ")).toContain("browser-local Homestead");
    expect(disclosure.costAndLimits.pricingMustBeRecheckedBeforeDeployment).toBe(true);
    expect(disclosure.disclosureVersion).toBe("2026.07.19.3");
    expect(disclosure.dataSent.join(" ")).toContain("explicitly previewed and confirmed feedback");
    expect(disclosure.storageAndRetention.feedbackInbox).toContain("owner-exportable");
    expect(disclosure.dataNotSent.join(" ")).toContain("unrelated");
    expect(disclosure.dataNotSent.join(" ")).toContain("contact details");
    expect(disclosure.credentials.githubTokenLocation).toContain("Issues read/write");
    const githubDisclosure=JSON.parse(await readFile("deploy/demo/github-provider-disclosure.json","utf8"));
    expect(githubDisclosure).toMatchObject({provider:"GitHub",fixedRepository:"mna42603/Homestead_OS",network:{backgroundPolling:false}});
    expect(githubDisclosure.credentials.permissions).toEqual(["Issues: read and write","Metadata: read"]);
    const phase3=await readFile("docs/DEMO_PHASE_3.md","utf8");
    expect(phase3).toContain("#112 GitHub issue publishing and automation are intentionally not implemented");
    const phase4=await readFile("docs/DEMO_PHASE_4.md","utf8");
    expect(phase4).toContain("## Demo Parity Check");
    expect(phase4).toContain("Issues: read and write");
  });
});
