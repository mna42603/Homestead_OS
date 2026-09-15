# Local Windows testing

Use a versioned package supplied for the testing round. Keep the entire extracted folder together.

1. Open `Install.exe`, review the installation screen and choose **Install**. Installation is for your Windows account. Microsoft Edge WebView2 Runtime must be installed or included in the offline package.
2. Open **Homestead OS** from the Start menu. On first run, create your owner account. Remember the username and password.
3. Add a task. Completing ordinary work records who did it and when; notes and actual time are optional. Confirm any configured work steps and enter actual meter readings when requested.
4. Close and reopen Homestead OS to check your records. Closing waits for queued task saves. If the app reports a save failure, keep it open and resolve the service error.

Before relying on important records, configure an available backup destination and create an encrypted backup. Store its passphrase safely: it can differ from your account password. Restore requires both the backup passphrase and confirmation of your current account password. Review the restore preview and safety-backup destination; the app reloads after restoration.

Rerunning the same package's installer repairs the default installation and retains data. Update failures retain a verified local safety snapshot. These local rollback copies are not substitutes for encrypted backups on another device.

Normal package-script uninstall preserves records. Explicit data removal is separate. Full graphical uninstall/distribution, signing, clean-machine coverage and support procedures must be reviewed before a public cohort is opened. This document describes the engineering test package; it does not announce a public release.
