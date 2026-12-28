using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

[assembly: AssemblyTitle("羁绊助手 · FGO 国服")]
[assembly: AssemblyProduct("FGO-Bond")]
[assembly: AssemblyVersion("1.0.0.0")]

static class Launcher
{
    [STAThread]
    static void Main()
    {
        try
        {
            string root = AppDomain.CurrentDomain.BaseDirectory;
            string data = Directory.CreateDirectory(Path.Combine(root, "data")).FullName;
            var start = new ProcessStartInfo(Path.Combine(root, @"runtime\pythonw.exe"), "-B server.py");
            start.WorkingDirectory = root;
            start.UseShellExecute = false;
            start.EnvironmentVariables["TEMP"] = start.EnvironmentVariables["TMP"] = data;
            using (var server = Process.Start(start))
            {
                if (server.WaitForExit(1800) && server.ExitCode != 0)
                    throw new Exception("请检查安装文件是否完整、目录是否可写，以及本机端口 19748 是否被占用。");
            }
        }
        catch (Exception e)
        {
            MessageBox.Show(e.Message, "羁绊助手启动失败", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}
