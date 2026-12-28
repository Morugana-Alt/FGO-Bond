using System;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Shell;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

// WindowChrome keeps native drag, double-click, snapping and edge resizing.
sealed class BondWindow : Window
{
    [DllImport("user32.dll")]
    static extern int GetSystemMetrics(int index);

    readonly WebView2 view = new WebView2 { DefaultBackgroundColor = System.Drawing.Color.Black };
    readonly StackPanel buttons = new StackPanel {
        Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right, Height = 31
    };

    Button CaptionButton(string name, string glyph, RoutedEventHandler click)
    {
        var button = new Button {
            Width = 46, Content = glyph, ToolTip = name, FontFamily = new FontFamily("Segoe MDL2 Assets"),
            FontSize = 10, Foreground = Brushes.White, Background = Brushes.Black,
            Template = (ControlTemplate)XamlReader.Parse(
                "<ControlTemplate xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation' TargetType='Button'>" +
                "<Border Background='{TemplateBinding Background}'><ContentPresenter HorizontalAlignment='Center' " +
                "VerticalAlignment='Center'/></Border></ControlTemplate>")
        };
        AutomationProperties.SetName(button, name);
        var hover = new SolidColorBrush(name == "关闭" ? Color.FromRgb(196,43,28) : Color.FromRgb(43,43,43));
        button.MouseEnter += delegate { button.Background = hover; };
        button.MouseLeave += delegate { button.Background = Brushes.Black; };
        button.Click += click;
        buttons.Children.Add(button);
        return button;
    }

    BondWindow(Uri page, string dataFolder)
    {
        Title = "羁绊助手 · FGO 国服";
        Icon = new DrawingImage(new GeometryDrawing(Brushes.White, null, Geometry.Parse(
            "M32 0 L61 32 32 64 3 32Z M32 12 C30 26 27 29 13 32 C27 35 30 38 32 52 C34 38 37 35 51 32 C37 29 34 26 32 12Z")));
        Background = Brushes.Black;
        Width = Math.Min(1480, SystemParameters.WorkArea.Width - 32);
        Height = Math.Min(950, SystemParameters.WorkArea.Height - 32);
        MinWidth = 400;
        MinHeight = 420;
        UseLayoutRounding = true;
        WindowStartupLocation = WindowStartupLocation.CenterScreen;
        WindowChrome.SetWindowChrome(this, new WindowChrome {
            CaptionHeight = 26, ResizeBorderThickness = new Thickness(5), UseAeroCaptionButtons = false,
            GlassFrameThickness = new Thickness(0), CornerRadius = new CornerRadius(0)
        });
        WindowChrome.SetIsHitTestVisibleInChrome(buttons, true);
        CaptionButton("最小化", "\uE921", delegate { SystemCommands.MinimizeWindow(this); });
        var zoom = CaptionButton("最大化", "\uE922", delegate {
            if (WindowState == WindowState.Maximized) SystemCommands.RestoreWindow(this);
            else SystemCommands.MaximizeWindow(this);
        });
        CaptionButton("关闭", "\uE8BB", delegate { SystemCommands.CloseWindow(this); });
        var layout = new DockPanel();
        DockPanel.SetDock(buttons, Dock.Top);
        layout.Children.Add(buttons);
        layout.Children.Add(view);
        Content = layout;
        // The embedded browser owns its own surface. Leave the resize edges with WPF.
        view.Margin = new Thickness(5,0,5,5);
        StateChanged += delegate {
            bool full = WindowState == WindowState.Maximized;
            zoom.Content = full ? "\uE923" : "\uE922";
            zoom.ToolTip = full ? "还原" : "最大化";
            AutomationProperties.SetName(zoom, (string)zoom.ToolTip);
            // A maximized window extends its invisible resize frame beyond the work area.
            const int SM_CXSIZEFRAME = 32, SM_CXPADDEDBORDER = 92;
            double inset = full ? (GetSystemMetrics(SM_CXSIZEFRAME) + GetSystemMetrics(SM_CXPADDEDBORDER))
                * PresentationSource.FromVisual(this).CompositionTarget.TransformFromDevice.M11 : 0;
            layout.Margin = new Thickness(inset);
            view.Margin = full ? new Thickness(0) : new Thickness(5,0,5,5);
        };
        Loaded += async delegate {
            try {
                var env = await CoreWebView2Environment.CreateAsync(null, dataFolder);
                if (!IsLoaded) return;
                await view.EnsureCoreWebView2Async(env);
                var core = view.CoreWebView2;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.AreDefaultContextMenusEnabled = false;
                core.Settings.AreBrowserAcceleratorKeysEnabled = false;
                core.Settings.IsZoomControlEnabled = false;
                core.NavigationStarting += (sender,e) => {
                    Uri dest;
                    e.Cancel = !Uri.TryCreate(e.Uri, UriKind.Absolute, out dest) ||
                        dest.GetLeftPart(UriPartial.Authority) != page.GetLeftPart(UriPartial.Authority);
                };
                core.NewWindowRequested += (sender,e) => e.Handled = true;
                core.Navigate(page.AbsoluteUri);
            } catch (Exception e) {
                Console.Error.WriteLine(e);
                if (IsLoaded) Application.Current.Shutdown(1);
            }
        };
        Closed += delegate { view.Dispose(); };
    }

    [STAThread]
    static int Main(string[] args)
    {
        Uri page;
        if (args.Length != 2 || !Uri.TryCreate(args[0], UriKind.Absolute, out page) ||
            page.Scheme != "http" || page.Host != "127.0.0.1") return 1;
        try { return new Application().Run(new BondWindow(page, args[1])); }
        catch (Exception e) { Console.Error.WriteLine(e); return 1; }
    }
}
