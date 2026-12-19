using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class InstallState { public string dataDirectory; public int port = 4173; }
internal sealed class ServiceState { public int processId; }
internal static class Program {
    [STAThread] static int Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        try {
            if (!Environment.Is64BitOperatingSystem || Environment.OSVersion.Version.Build < 19045 || Environment.GetEnvironmentVariable("PROCESSOR_ARCHITECTURE") == "ARM64") throw new Exception("Homestead OS requires Windows 10 22H2 or Windows 11 on an x64 computer.");
            Application.Run(new DesktopWindow());
            return 0;
        } catch (Exception) { MessageBox.Show("Homestead OS could not start. Repair the installation and confirm that Microsoft Edge WebView2 Runtime is installed.", "Homestead OS", MessageBoxButtons.OK, MessageBoxIcon.Error); return 1; }
    }
}

internal sealed class DesktopWindow : Form {
    readonly Label message = new Label { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter, Text = "Starting Homestead OS...", Font = new Font("Segoe UI", 13) };
    readonly Button retry = new Button { Dock = DockStyle.Bottom, Height = 48, Text = "Retry", Visible = false };
    readonly string appRoot = AppDomain.CurrentDomain.BaseDirectory;
    readonly bool setup = Path.GetFileNameWithoutExtension(Application.ExecutablePath).Equals("Install", StringComparison.OrdinalIgnoreCase);
    InstallState state;
    Process service;
    ServiceJob serviceJob;
    Mutex mutex;
    WebView2 web;
    bool closing;
    bool starting;
    bool closeApproved;
    bool preparingClose;
    readonly System.Windows.Forms.Timer monitor = new System.Windows.Forms.Timer { Interval = 2000 };

    public DesktopWindow() {
        Text = setup ? "Install Homestead OS" : "Homestead OS";
        Width = 1200; Height = 820; MinimumSize = new Size(640, 480);
        StartPosition = FormStartPosition.CenterScreen;
        Controls.Add(message); Controls.Add(retry);
        retry.Click += async delegate { if (setup) await Install(); else await Start(); };
        Shown += async delegate {
            if (setup) { message.Text = "Install Homestead OS for this Windows account.\n\nYour records stay on this computer. Existing records are retained.\n\nMicrosoft Edge WebView2 Runtime is required."; retry.Text = "Install"; retry.Visible = true; }
            else await Start();
        };
        monitor.Tick += delegate { if (!starting && service != null && service.HasExited) Fail("The local service stopped. Your saved records remain on this computer. Retry to reopen Homestead OS."); };
        FormClosing += async delegate(object sender, FormClosingEventArgs e) {
            if (closeApproved || web == null || web.CoreWebView2 == null) return;
            e.Cancel = true;
            if (preparingClose) return;
            preparingClose = true;
            try {
                string command = new JavaScriptSerializer().Serialize(new { expression = "typeof window.homesteadPrepareToClose === 'function' ? window.homesteadPrepareToClose() : true", awaitPromise = true, returnByValue = true });
                string result = await web.CoreWebView2.CallDevToolsProtocolMethodAsync("Runtime.evaluate", command);
                if (result.Contains("exceptionDetails") || !result.Replace(" ", "").Contains("\"value\":true")) throw new Exception("Pending writes did not finish.");
                closeApproved = true; Close();
            } catch { MessageBox.Show("Work is still being saved or a backup/recovery operation is running. Keep this window open until it finishes, then close again. If the operation failed, resolve the reported local service error first.", "Saving work", MessageBoxButtons.OK, MessageBoxIcon.Warning); }
            finally { preparingClose = false; }
        };
        FormClosed += delegate { closing = true; monitor.Stop(); if (web != null) web.Dispose(); StopOwnedService(); if (mutex != null) mutex.Dispose(); };
    }
    static string Quote(string value) { if (value.Contains("\"")) throw new Exception("Invalid path"); return "\"" + value.TrimEnd('\\') + "\""; }
    static async Task RunScript(string script, string arguments) {
        var start = new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "WindowsPowerShell\\v1.0\\powershell.exe"), "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File " + Quote(script) + " " + arguments) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true };
        using (var process = Process.Start(start)) {
            var stdout = process.StandardOutput.ReadToEndAsync(); var stderr = process.StandardError.ReadToEndAsync();
            await Task.Run(() => process.WaitForExit()); await stdout; await stderr;
            if (process.ExitCode != 0) throw new Exception("The local operation could not complete.");
        }
    }
    async Task Install() {
        retry.Enabled = false; message.Text = "Checking and installing Homestead OS...";
        try {
            bool runtimeMissing = false;
            try { CoreWebView2Environment.GetAvailableBrowserVersionString(); }
            catch (WebView2RuntimeNotFoundException) { runtimeMissing = true; }
            if (runtimeMissing) {
                string runtime = Path.Combine(appRoot, "runtime", "MicrosoftEdgeWebView2RuntimeInstallerX64.exe");
                if (!File.Exists(runtime)) throw new Exception("The offline WebView2 runtime is not included in this package.");
                using (var installer = Process.Start(new ProcessStartInfo(runtime, "/silent /install") { UseShellExecute = false, CreateNoWindow = true })) {
                    await Task.Run(() => installer.WaitForExit());
                    if (installer.ExitCode != 0) throw new Exception("WebView2 runtime installation failed.");
                }
                CoreWebView2Environment.GetAvailableBrowserVersionString();
            }
            await RunScript(Path.Combine(appRoot, "install.ps1"), "-CreateShortcut -StopAfterValidation");
            message.Text = "Homestead OS is installed. Open Homestead OS from your Start menu.\n\nCreate your owner account, then add your first task.";
            retry.Visible = false;
        } catch { message.Text = "Installation did not complete. Check available disk space and Microsoft Edge WebView2 Runtime, then retry. Existing records are retained."; }
        finally { retry.Enabled = true; }
    }
    async Task Start() {
        if (starting || closing) return;
        starting = true; retry.Visible = false; message.Text = "Opening your homestead..."; message.Visible = true;
        try {
            CoreWebView2Environment.GetAvailableBrowserVersionString();
            string installRoot = Directory.GetParent(appRoot.TrimEnd(Path.DirectorySeparatorChar)).FullName;
            state = new JavaScriptSerializer().Deserialize<InstallState>(File.ReadAllText(Path.Combine(installRoot, "install-state.json")));
            if (state == null || !Path.IsPathRooted(state.dataDirectory) || state.port < 1024 || state.port > 65535) throw new Exception("Invalid installation state");
            if (mutex == null) {
                string key; using (var hash = SHA256.Create()) key = BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(Path.GetFullPath(state.dataDirectory).ToUpperInvariant()))).Replace("-", "");
                bool created; mutex = new Mutex(false, "Local\\HomesteadOS-" + key, out created);
                if (!created) { mutex.Dispose(); mutex = null; Fail("Homestead OS is already open for this data directory. Switch to its existing window."); return; }
            }
            await RunScript(Path.Combine(installRoot, "scripts/start-windows-local-service.ps1"), "-DataDirectory " + Quote(state.dataDirectory) + " -CoreApiPath " + Quote(Path.Combine(appRoot, "core-api.exe")) + " -Port " + state.port);
            var marker = new JavaScriptSerializer().Deserialize<ServiceState>(File.ReadAllText(Path.Combine(state.dataDirectory, "local-service.pid")));
            service = Process.GetProcessById(marker.processId);
            serviceJob = new ServiceJob(service);
            if (closing) { StopOwnedService(); return; }
            string origin = "http://127.0.0.1:" + state.port;
            web = new WebView2 { Dock = DockStyle.Fill };
            Controls.Add(web); web.BringToFront();
            var environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(state.dataDirectory, "cache", "webview2"));
            await web.EnsureCoreWebView2Async(environment);
            web.CoreWebView2.Settings.AreDevToolsEnabled = false;
            web.CoreWebView2.Settings.AreHostObjectsAllowed = false;
            web.CoreWebView2.Settings.IsWebMessageEnabled = false;
            web.CoreWebView2.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs e) { e.Handled = true; };
            web.CoreWebView2.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs e) { Uri uri; if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out uri) || uri.GetLeftPart(UriPartial.Authority) != origin) e.Cancel = true; };
            web.CoreWebView2.PermissionRequested += delegate(object sender, CoreWebView2PermissionRequestedEventArgs e) { e.State = CoreWebView2PermissionState.Deny; };
            bool needsOwner;
            using (var client = new HttpClient()) { client.Timeout = TimeSpan.FromSeconds(10); needsOwner = (await client.GetStringAsync(origin + "/api/auth/bootstrap-status")).Contains("true"); }
            web.Source = new Uri(origin + (needsOwner ? "/#setup/users" : "/#overview"));
            message.Visible = false; monitor.Start();
            if (Environment.GetEnvironmentVariable("HOMESTEAD_DESKTOP_SELF_TEST") == "1") {
                bool loaded = false;
                for (int attempt = 0; attempt < 30 && !closing; attempt++) {
                    await Task.Delay(500);
                    var content = await web.CoreWebView2.ExecuteScriptAsync("document.readyState === 'complete' && !!document.querySelector('input[type=password]') && document.body.innerText.toLowerCase().includes('owner')");
                    if (content == "true") { loaded = true; break; }
                }
                File.WriteAllText(Path.Combine(state.dataDirectory, "desktop-self-test.json"), "{\"pageLoaded\":" + (loaded ? "true" : "false") + ",\"serviceStarted\":true}");
                Close();
            }
        } catch { StopOwnedService(); Fail("Homestead OS could not open. Check Microsoft Edge WebView2 Runtime, available disk space, and whether another Homestead OS service is using the local port. Your saved records were not removed."); }
        finally { starting = false; }
    }
    void Fail(string text) { monitor.Stop(); if (web != null) { web.Dispose(); web = null; } message.Text = text; message.Visible = true; message.BringToFront(); retry.Visible = true; retry.BringToFront(); }
    void StopOwnedService() { if (serviceJob != null) { serviceJob.Dispose(); serviceJob = null; } if (service != null) { try { if (!service.HasExited) { service.Kill(); service.WaitForExit(10000); } } catch { } service.Dispose(); service = null; } }
}
