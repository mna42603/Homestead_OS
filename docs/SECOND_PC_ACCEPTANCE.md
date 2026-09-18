# Homestead OS: second-PC testing

This is an unpublished test candidate. Use invented names and records for this testing round.

## Start

1. Copy the ZIP to the other Windows PC and extract the entire folder.
2. Double-click Test-This-PC.cmd. It creates a separate test installation and checks that the native app opens. No Node.js or Rust installation is required.
3. Open Test Results. Read clean-machine-result.txt. If it reports failure, keep that folder and report the message. WebView2 Runtime is required; an offline runtime installer is included only when the package's runtime folder is present.
4. Open the Homestead OS Test shortcut in Test Results to perform the checks below. It points to the isolated test installation, not your regular installation.

## First day and restart

- Create a test owner. Record roughly how long it takes to reach a usable task list and anything confusing.
- In Accounts, create a recovery key and save it privately. Do not include the key or password in test results.
- Set a homestead name. Try leaving the address and acreage unknown. Choose the modules you want to test.
- Upload a small logo, replace it, and remove it. Save and reopen to check each change.
- Add one animal, one growing area, one asset, and one task with minimal information.
- Complete the task. Check that the completion history identifies who completed it.
- Close and reopen the app, then restart Windows normally and open it again. Confirm the records and completion remain.

## Assigned farm work

- Create a synthetic asset and a maintenance plan requiring an hours reading. Choose both a task and informational Calendar entry. Assign it to a restricted test worker.
- Sign in as that worker. Open the assigned task, check its current equipment/location details, enter the reading, and complete the checklist. Confirm unrelated Property records remain unavailable.
- Return as owner. Check the maintenance history, next meter threshold, and exactly one next task and Calendar entry. Refresh and check again.
- Reopen the completed occurrence. Confirm its future task and event disappear from active work. Complete it again with its original reading and confirm the same next occurrence returns once.
- Repeat with verification required: next maintenance work must wait for approval. Reject a submission and check rework.
- Accept a synthetic Garden plan and assign a stage to the worker. Complete the stage; check its actual date and Calendar task status. Reopen without erasing that actual date.

## Recovery and storage

- Sign out. Use Forgot your owner password? and the saved key to set a new password. Confirm old sessions cannot continue, and create a new recovery key.
- Create an encrypted backup of the invented records to a USB drive if available. Save the backup passphrase privately.
- Eject the USB drive safely and try another backup. Confirm the app explains the missing destination and records the failure.
- Reconnect the same drive, retry, and confirm success.
- Change an invented record, preview the earlier backup, then restore it with its passphrase and the current account password. Confirm the earlier records and attachments return. Create a fresh recovery key after full restore.
- Do not force a physical power cut. Record any naturally occurring interruption and its result. Controlled process-kill tests are covered separately by engineering acceptance.

## Phone/tablet

The native service listens only on this PC. A phone cannot connect directly to its loopback URL. Connected-device testing requires the supported private HTTPS access setup; do not open router ports or publish the service to run this checklist. Until that setup is configured and tested, mark physical phone/tablet access pending. Browser viewport tests do not prove physical-device support.

When a supported private connection is available, sign in and check navigation, touch targets, on-screen keyboard, creation and saving, attachment selection, and refresh on both phone and tablet. Verify another role sees only permitted records.

## Return results

Send clean-machine-result.txt and fill in the following. Exclude passwords, keys, backup passphrases, and personal records.

- Windows version:
- Native automated check: pass / fail
- First-day workflow: pass / fail; time:
- Save, close/reopen, and Windows restart: pass / fail
- Recovery key: pass / fail
- Logo and attachment selection: pass / fail
- USB disconnect/reconnect and restore: pass / fail / not tested
- Physical phone/tablet: pass / fail / pending private connection
- Confusing steps or defects, including steps to reproduce:

Keep the package version and Test Results folder until the testing round is reviewed.
