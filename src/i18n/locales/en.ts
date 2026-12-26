export default {
  common: {
    download: "Download Now",
    viewDocs: "View Docs",
    backToHome: "Back to Home",
    home: "Home",
    features: "Features",
    downloadCenter: "Download Center",
    docs: "Docs",
    beta: "Stable",
    contactUs: "Contact Us (GitHub)",
    privacyPolicy: "Privacy Policy",
    termsOfService: "Terms of Service",
    allRightsReserved: "All rights reserved.",
    notAffiliated: "Minecraft is a trademark of Mojang AB. Not affiliated with Microsoft/Mojang.",
    loading: "Loading...",
    preparing: "Preparing...",
    error: "Error",
    retry: "Retry",
    switchLanguage: "Switch Language",
    switchToDark: "Switch to Dark Mode",
    switchToLight: "Switch to Light Mode",
    openMenu: "Open Menu",
    closeMenu: "Close Menu",
    skipToContent: "Skip to Content",
  },
  nav: {
    home: "Home",
    features: "Features",
    download: "Download",
    docs: "Docs",
    blog: "Blog",
    tools: "Tools",
  },
  hero: {
    title: "On Android <span class='text-[var(--brand)]'>Redefining</span> Java Experience",
    description: "Zalith Launcher is a Minecraft: Java Edition launcher built for Android — great performance, a clean interface, and deep customization.",
    speed: "Fast Launch",
    speedDesc: "Starts quickly, gets you into the game",
    safe: "Pure & Safe",
    safeDesc: "Open source, no ads, no unnecessary permission requests",
    custom: "Highly Customizable",
    customDesc: "Tweak the UI and game parameters yourself",
  },
  features: {
    title: "Why Choose Zalith?",
    subtitle: "Built for playing Java Edition on mobile.",
    ui: {
      title: "Modern UI Experience",
      desc: "Clean interface, straightforward navigation. Everything you need is where you expect it."
    },
    download: {
      title: "All-in-One Download",
      desc: "Download game cores, mods, modpacks, and resource packs directly. Multiple mirror sources for users in China."
    },
    version: {
      title: "Version Management",
      desc: "Version isolation and custom paths. Manage Vanilla, Fabric, and Forge side by side without conflicts."
    },
    render: {
      title: "Multiple Renderers",
      desc: "Several renderer options with adjustable parameters. Pick what works for your device and balance visuals with framerate."
    },
    multiplayer: {
      title: "Multiplayer",
      desc: "Connect to servers directly and play with friends."
    },
    settings: {
      title: "Customizable Settings",
      desc: "Game parameters, control layouts, language, themes — you can change all of it."
    }
  },
  download: {
    title: "Get Zalith Launcher",
    subtitle: "Pick the version that fits your device",
    recommend: "Recommended",
    legacy: "Legacy",
    apiFailed: "API Access Restricted",
    apiFailedDesc: "Remote version APIs are inaccessible, switched to local cache.",
    publishedAt: "Published at",
    deviceType: "Device Type",
    source: "Download Source",
    assetsTitle: "Asset List",
    noAssets: "No matching files for this architecture",
    releaseNotes: "Release Notes",
    noNotes: "No detailed release notes available",
    downloads: "Downloads",
    fetchingRelease: "Fetching latest release info...",
    fetchingNotes: "Loading release notes...",
    syncing: "Syncing...",
    speedTesting: "Testing...",
    cloudDrive: "Cloud Drive",
    cloudDriveDesc: "Recommended for users in China",
    cloudDriveBtn: "Open Cloud Drive",
    devices: {
      all: "All Files",
      allDesc: "Display all downloadable assets",
      android: "Universal Version",
      androidDesc: "Don't know which one? Choose this",
      arm64: "ARM64",
      arm64Desc: "Qualcomm Snapdragon/Dimensity (64-bit)",
      armeabi: "ARMv7",
      armeabiDesc: "Legacy 32-bit Processors",
      x86_64: "x86-64",
      x86_64Desc: "Emulators or Intel (64-bit)",
      x86: "x86",
      x86Desc: "Intel (32-bit)",
      universal: "Universal",
      universalDesc: "Maximum compatibility (All archs)",
    },
  },
  footer: {
    desc: "A clean Minecraft Java launcher for Android users. Open source, community maintained.",
    projects: "Projects",
    community: "Community",
    support: "Support",
    afdian: "Afdian Support",
    githubOrg: "GitHub Org",
    qqGroup: "QQ Group (Donation Required)",
    weblate: "Weblate Translation",
    globalNodes: "Global Nodes",
    poweredBy: "Powered by Community",
    builtOn: "Built on",
    commit: "Commit",
    branch: "Branch",
    icp: "新ICP备2024015133号-4",
  },
  music: {
    title: "Note Block Music",
    subtitle: "Play Minecraft note block songs (.nbs) right in your browser",
    nowPlaying: "Now Playing",
    playlist: "Playlist",
    import: "Import .nbs",
    importHint: "You can also drop .nbs files onto this panel — files are parsed locally.",
    loading: "Loading tracks...",
    loadFailed: "Could not load the bundled tracks. You can still import a local .nbs file.",
    retry: "Retry",
    parseFailed: "Could not parse {{name}}. Make sure it is a valid .nbs file.",
    invalidFile: "{{name}} is not an .nbs file.",
    fileTooLarge: "{{name}} exceeds the {{size}} MB size limit.",
    empty: "No tracks yet",
    play: "Play",
    pause: "Pause",
    previous: "Previous",
    next: "Next",
    loop: "Loop",
    volume: "Volume",
    mute: "Mute",
    unmute: "Unmute",
    seek: "Seek",
    noTrack: "Pick a track to start playing",
    unknownAuthor: "Unknown author",
    originalAuthor: "Original author",
    notes: "Notes",
    tempo: "Tempo",
    local: "Local",
    aboutTitle: "About NBS music",
    about1: "NBS is the note block song format used by Note Block Studio (OpenNBS) to arrange pitch, instruments and rhythm for Minecraft note blocks.",
    about2: "Export a .nbs file from Note Block Studio or OpenNBS, then click \"Import .nbs\" or drop it here to play it in the browser.",
    about3: "Playback is synthesized live with the Web Audio API, so no audio assets are downloaded. Everything is parsed locally and files are never uploaded.",
    attribution: "Bundled samples: Njalla and Shibboleth come from the OpenNBS/nbs.js test samples (MIT, by encode42); the rest are demo arrangements of public-domain melodies.",
  },
  tools: {
    title: "Tools",
    subtitle: "Online Minecraft note block music tools: play .nbs files, convert audio formats and transcribe audio to note block songs",
    experimental: "The tools on this page are experimental and not guaranteed to be stable. PRs and feedback are welcome.",
    experimentalLink: "Visit the GitHub repository",
    playerTab: "NBS Player",
    converterTab: "NBS Converter",
    audioTab: "Audio to NBS",
    converter: {
      title: "NBS Converter",
      subtitle: "Export .nbs songs as WAV audio or MIDI files — everything runs locally in your browser.",
      dropTitle: "Drop an .nbs file here, or click to choose",
      dropHint: "Supports .nbs files exported from Note Block Studio / OpenNBS, up to {{size}} MB",
      chooseFile: "Choose .nbs file",
      changeFile: "Change file",
      removeFile: "Remove",
      invalidFile: "{{name}} is not an .nbs file.",
      fileTooLarge: "{{name}} exceeds the {{size}} MB size limit.",
      parseFailed: "Could not parse {{name}}. Make sure it is a valid .nbs file.",
      notesLabel: "Notes",
      tempoLabel: "Tempo",
      layersLabel: "Layers",
      instrumentsLabel: "Instruments",
      outputFormat: "Output format",
      wav: {
        title: "WAV audio",
        desc: "Render lossless stereo audio with the built-in synth — ready to play or edit.",
      },
      midi: {
        title: "MIDI file",
        desc: "Export a Standard MIDI File for use in a DAW or music software.",
      },
      convert: "Convert",
      converting: "Converting...",
      rendering: "Rendering audio — longer tracks may take a moment...",
      result: "Conversion complete",
      download: "Download file",
      failed: "Conversion failed. Please try again.",
      tooLongForWav: "This track is longer than {{minutes}} minutes. WAV export is unavailable; use MIDI instead.",
      aboutTitle: "Notes",
      about1: "Files are parsed and converted locally in your browser and are never uploaded.",
      about2: "WAV is rendered offline by the site's synthesizer, so the timbre is an approximation of Minecraft note blocks.",
      about3: "MIDI uses the Standard MIDI File format; each instrument gets its own channel and percussion uses channel 10.",
      about4: "Exports contain a single full pass; NBS loop settings are not applied to the output.",
    },
    audio: {
      title: "Audio to NBS",
      subtitle: "Transcribe the main melody of an MP3, WAV, OGG or M4A file into a Minecraft note block song (.nbs).",
      dropTitle: "Drop an audio file here, or click to choose",
      dropHint: "Supports MP3 / WAV / OGG / M4A / FLAC, up to {{size}} MB and {{minutes}} minutes",
      chooseFile: "Choose audio file",
      changeFile: "Change file",
      removeFile: "Remove",
      modeLabel: "Mode",
      modePoly: "Polyphonic (melody + chords)",
      modeMelody: "Melody only",
      sensitivityLabel: "Sensitivity",
      sensitivityLow: "Stable",
      sensitivityNormal: "Normal",
      sensitivityHigh: "Sensitive",
      invalidFile: "{{name}} is not a supported audio format.",
      fileTooLarge: "{{name}} exceeds the {{size}} MB size limit.",
      decodeFailed: "Could not decode {{name}}. Make sure it is a valid audio file.",
      tooLong: "This audio is longer than {{minutes}} minutes. Please trim it first.",
      noNotes: "No clear melody was detected. Try audio with a more prominent melody.",
      failed: "Conversion failed. Please try again.",
      convert: "Transcribe",
      converting: "Transcribing...",
      analyzing: "Analyzing audio...",
      result: "Conversion complete",
      download: "Download .nbs",
      noteCount: "Notes",
      duration: "Duration",
      tempo: "Output tempo",
      aboutTitle: "Notes",
      about1: "Everything is decoded and analyzed locally in your browser; audio is never uploaded.",
      about2: "This extracts multiple voices and chords (approximate transcription). Drums and complex arrangements are not fully reproduced.",
      about3: "The output is an .nbs note block song that you can import into the NBS Player here or open in Note Block Studio.",
      about4: "The output tempo is aligned to a 16th-note grid based on the detected beat; pitches keep their original register and map onto the NBS 0–87 key range.",
    },
  },
  notFound: {
    title: "Page Not Found",
    description: "The page you're looking for doesn't exist or has been moved.",
  },
  inAppBrowser: {
    title: "Open in Your Browser",
    description: "You're viewing this page in an in-app browser. The page may not display correctly and downloads may not work. For the full experience, please open it in your system browser.",
    hint: "Tap the \"···\" menu in the top right and choose \"Open in browser\"",
    continue: "Continue Anyway",
  },
  blog: {
    title: "Blog",
    subtitle: "Latest updates, dev logs, and tutorials for Zalith Launcher",
    readMore: "Read More",
    readingTime: "{{minutes}} min read",
    publishedOn: "Published on",
    by: "by",
    tags: "Tags",
    category: "Category",
    allPosts: "All Posts",
    noPosts: "No posts yet",
    availableIn: "Available in",
    toc: "Table of Contents",
    relatedPosts: "Related Posts",
    search: "Search articles...",
    backToList: "Back to blog list",
    notFound: "Article not found",
    lastBuild: "Last build",
  },
  privacy: {
    lastUpdated: "Last Updated: Feb 8, 2026",
    version: "Version 1.2",
    questionTitle: "Questions about policy?",
    questionDesc: "If you need further information about how we handle your data, feel free to contact us.",
    submitIssue: "Open Issue",
    content: `# Privacy Policy

Zalith Launcher ("we") respects your privacy and takes steps to protect your personal information. This Privacy Policy explains how we handle your data when you visit our website and use our services.

## 1. Information We Collect

### 1.1 Static Deployment & Data Collection
This website is a static site primarily deployed on edge computing nodes.
- **No Data Collection**: We do not actively collect, store, or process any of your personal data.
- **No User Blocking**: We are committed to providing an open and fair access experience and will not restrict or block any user for any reason.

### 1.2 Use of IP Addresses
When you visit our website, we use your IP address to identify your general geographic region. This is used solely to:
- Determine the display language of the redirection popup.
- Enhance your overall browsing experience.
We do not log or persistently store your full IP address.

### 1.3 Use of Local Storage (LocalStorage)
We use the browser's Local Storage (LocalStorage) instead of traditional Cookies to enhance your browsing experience. This includes:
- **Language Preferences**: Remembering your chosen interface language.
- **Access Optimization**: Caching your IP location detection results (valid for 24 hours).
These data are stored only locally on your device and are not uploaded to our servers.

## 2. How We Use Your Information

We use the collected information to:
- Maintain the operation and security of the website.
- Analyze website traffic to optimize user experience.

## 3. Information Sharing and Disclosure

We do not sell or rent your personal information to third parties.

## 4. Data Security

We implement reasonable security measures to protect your information from unauthorized access, alteration, or disclosure.

## 5. Policy Updates

We may update this Privacy Policy from time to time. We recommend checking this page periodically for the latest information.`,
  },
  terms: {
    lastUpdated: "Last Updated: Feb 8, 2026",
    version: "Version 1.0",
    questionTitle: "Questions about terms?",
    questionDesc: "If you need further information about these terms of service, feel free to contact us.",
    submitIssue: "Open Issue",
    content: `# Terms of Service

Welcome to the Zalith Launcher official website. By accessing and using this website, you agree to the following terms of service.

## 1. Service Description

Zalith Launcher is a third-party Minecraft: Java Edition launcher for Android devices. This website only provides project information, download links, blog posts, and related documentation.

## 2. Usage Rules

- You may not use this website for any illegal, infringing, or disruptive activities.
- You may not maliciously scrape, copy, or use the website content for commercial purposes.
- Downloading and using Zalith Launcher means you understand and agree to its open-source license.

## 3. Intellectual Property

The intellectual property rights of this website and related open-source projects belong to their respective owners. Minecraft is a trademark of Mojang AB and is not affiliated with this project.

## 4. Disclaimer

This website is provided "as is" without any express or implied warranties regarding continuity, accuracy, or completeness. You use the content of this website at your own risk.

## 5. Terms Updates

We may update these Terms of Service from time to time. We recommend checking this page periodically for the latest information.`,
  }
};
