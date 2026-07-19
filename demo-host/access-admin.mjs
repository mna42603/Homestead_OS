import { readAccessState, writeAccessState, createInvitation, resetInvitation, revokeTester } from "./access-store.mjs";
import { fileURLToPath } from "node:url";
import { rm } from "node:fs/promises";

const path = process.env.DEMO_ACCESS_STATE_PATH || fileURLToPath(new URL("./data/access-state.json", import.meta.url));
const publicOrigin = String(process.env.DEMO_PUBLIC_ORIGIN || "").replace(/\/$/, "");
const logPath = process.env.DEMO_ACCESS_LOG_PATH || fileURLToPath(new URL("./data/access.log", import.meta.url));
const [command, ...args] = process.argv.slice(2);
const state = await readAccessState(path);
const save = () => writeAccessState(path, state);
const value = (name) => { const index=args.indexOf(`--${name}`); return index >= 0 ? args[index+1] : null; };

if (command === "invite") {
  if (!publicOrigin) throw new Error("DEMO_PUBLIC_ORIGIN is required to create invitation links.");
  const { tester, token } = createInvitation(state, { alias:value("alias"), email:value("email"), expiresAt:value("expires") });
  await save();
  console.log(JSON.stringify({ testerAccessId:tester.id, alias:tester.alias, expiresAt:tester.expiresAt, invitationUrl:`${publicOrigin}/invite/${token}` }, null, 2));
} else if (command === "list") {
  console.table(state.testers.map(({ invitationHash, devices, ...tester }) => ({ ...tester, devices:Object.keys(devices||{}).length, invitationPending:Boolean(invitationHash) })));
} else if (command === "revoke") {
  const tester=revokeTester(state, value("id")); await save(); console.log(`Revoked ${tester.id} (${tester.alias})`);
} else if (command === "reset-invite") {
  if (!publicOrigin) throw new Error("DEMO_PUBLIC_ORIGIN is required.");
  const {tester,token}=resetInvitation(state,value("id")); await save(); console.log(`${publicOrigin}/invite/${token}`); console.error(`Replaced invitation for ${tester.id}`);
} else if (command === "disable") {
  state.enabled=false; await save(); console.log("Private preview disabled.");
} else if (command === "enable") {
  state.enabled=true; await save(); console.log("Private preview enabled.");
} else if (command === "expire-round") {
  state.round.expiresAt=new Date().toISOString(); await save(); console.log(`Expired ${state.round.id}`);
} else if (command === "new-round") {
  state.round={id:value("id")||`round-${new Date().toISOString().slice(0,10)}`,expiresAt:value("expires")}; await save(); console.log(`Started ${state.round.id}`);
} else if (command === "delete") {
  const id=value("id"); const before=state.testers.length; state.testers=state.testers.filter((tester)=>tester.id!==id);
  if(state.testers.length===before) throw new Error("Tester not found."); await save(); console.log(`Deleted access record ${id}`);
} else if (command === "purge-logs") {
  await rm(logPath,{force:true}); console.log("Deleted access security log.");
} else {
  console.log("Commands: invite --alias NAME --email ADDRESS [--expires ISO] | list | revoke --id ID | reset-invite --id ID | delete --id ID | enable | disable | expire-round | new-round [--id ID] [--expires ISO] | purge-logs");
  process.exitCode=command?1:0;
}
