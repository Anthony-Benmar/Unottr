(() => {
  const headerMount = document.getElementById("site-header");
  const pageMount = document.getElementById("route-content");
  const footerMount = document.getElementById("site-footer");
  const scriptUrl = document.currentScript?.src;
  const appBasePath = scriptUrl ? new URL(".", scriptUrl).pathname : "/";
  const routePrefix = appBasePath === "/" ? "" : appBasePath.replace(/\/$/, "");
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const setStoryStep = (buttons, activeIndex) => {
    buttons.forEach((button, index) => {
      const active = index === activeIndex;
      if (active) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
      button.classList.toggle("max-lg:border-plum", active);
      button.classList.toggle("max-lg:bg-plum", active);
      button.classList.toggle("max-lg:text-white", active);
      button.classList.toggle("max-lg:border-rule", !active);
      button.classList.toggle("max-lg:text-ink-body", !active);
      button.querySelector(".step-index")?.classList.toggle("text-ink-faint", !active);
      button.querySelector(".step-index")?.classList.toggle("text-lilac", active);
      button.querySelector(".heading")?.classList.toggle("text-ink", active);
      button.querySelector(".heading")?.classList.toggle("text-ink-body", !active);
    });
  };
  const normalizePath = (path) => {
    let decoded = path;
    try {
      decoded = decodeURIComponent(path);
    } catch (error) {
      console.warn("Could not decode the requested route.", error);
    }
    return decoded.replace(/\/+$/, "") || "/";
  };

  function navigateToRoute(path, options = {}) {
    const normalized = normalizePath(path);
    window.history.pushState({ route: normalized }, "", `${appBasePath}#${normalized}`);
    renderRoute(normalized, options);
  }

  function resolveAssetPath(path) {
    if (/^\/(?:images|blog|_next)\//.test(path)) {
      return `${appBasePath}${path.slice(1)}`;
    }
    return path;
  }

  function resolvePageAssets(scope) {
    if (!routePrefix) return;
    scope.querySelectorAll("[src], [poster]").forEach((element) => {
      ["src", "poster"].forEach((attribute) => {
        const path = element.getAttribute(attribute);
        if (path) element.setAttribute(attribute, resolveAssetPath(path));
      });
    });
    scope.querySelectorAll("[srcset]").forEach((element) => {
      const srcset = element.getAttribute("srcset");
      if (!srcset) return;
      element.setAttribute(
        "srcset",
        srcset.replace(/(^|,\s*)(\/(?:images|blog|_next)\/)/g, (_, separator, path) => `${separator}${resolveAssetPath(path)}`)
      );
    });
    scope.querySelectorAll('a[href^="/images/"], a[href^="/blog/"], a[href^="/_next/"]').forEach((element) => {
      const path = element.getAttribute("href");
      if (path && /\.[a-z0-9]{2,5}(?:[?#]|$)/i.test(path)) {
        element.setAttribute("href", resolveAssetPath(path));
      }
    });
  }

  let pages = new Map();
  let smoothScroll = null;
  let revealObserver = null;
  let wordObserver = null;
  let slideTimer = 0;
  let animationFrame = 0;
  let currentRoute = "/";

  function routeFromLocation() {
    if (window.location.hash.startsWith("#/")) {
      const route = window.location.hash.slice(1).split("#", 1)[0];
      return normalizePath(route);
    }
    const path = normalizePath(window.location.pathname.replace(/\/index\.html$/i, ""));
    if (routePrefix && (path === routePrefix || path.startsWith(`${routePrefix}/`))) {
      return normalizePath(path.slice(routePrefix.length));
    }
    return path;
  }

  function scrollToTop() {
    if (smoothScroll) {
      smoothScroll.scrollTo(0, { immediate: true, force: true });
    } else {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
    }
  }

  function updateNavigation(path) {
    headerMount.querySelectorAll("a[href]").forEach((link) => {
      let linkPath = "";
      try {
        linkPath = normalizePath(new URL(link.href, window.location.href).pathname);
      } catch {
        return;
      }
      if (linkPath === path && linkPath !== "/") {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    });
  }

  function setupReveals(scope) {
    revealObserver?.disconnect();
    wordObserver?.disconnect();

    const revealItems = scope.querySelectorAll("[data-reveal]");
    if ("IntersectionObserver" in window) {
      revealObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
      revealItems.forEach((item) => revealObserver.observe(item));
    } else {
      revealItems.forEach((item) => item.classList.add("is-visible"));
    }

    const wordGroups = scope.querySelectorAll("[data-scroll-words]");
    if ("IntersectionObserver" in window) {
      wordObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.querySelectorAll(".scroll-word").forEach((word, index) => {
            word.style.setProperty("--word-delay", `${Math.min(index * 38, 420)}ms`);
            word.classList.add("is-in");
          });
        });
      }, { threshold: 0.18 });
      wordGroups.forEach((group) => {
        group.setAttribute("data-armed", "");
        wordObserver.observe(group);
      });
    }
  }

  function setupHero(scope) {
    const hero = scope.querySelector("[data-parallax-hero]");
    if (!hero) return null;

    const stage = hero.querySelector("[data-parallax-stage]");
    const opening = hero.querySelector('[data-layer="opening"]');
    const sky = hero.querySelector('[data-layer="sky"]');
    const peak = hero.querySelector('[data-layer="peak"]');
    const mist = hero.querySelector('[data-layer="mist"]');
    const product = hero.querySelector('[data-layer="product"]');
    const reveal = hero.querySelector('[data-layer="reveal"]');
    const cue = hero.querySelector('[data-layer="cue"]');
    const tabs = [...hero.querySelectorAll("[data-screen-tab]")];
    const shots = [...hero.querySelectorAll("[data-screen-shot]")];
    const titles = [...hero.querySelectorAll("[data-screen-title]")];
    const progressBars = [...hero.querySelectorAll("[data-screen-progress]")];
    let activeSlide = 0;
    const platform = navigator.userAgentData?.platform || navigator.platform || "";
    const platformName = /win/i.test(platform) ? "Windows" : /mac/i.test(platform) ? "macOS" : /linux/i.test(platform) ? "Linux" : "";

    if (platformName) {
      hero.querySelectorAll('a[href="/download"]').forEach((link) => {
        const label = link.querySelector("span");
        if (label?.textContent.trim() === "Download free") {
          label.textContent = `Download for ${platformName}`;
        }
        if (platformName === "Windows") {
          const icon = link.querySelector("svg");
          if (icon) {
            icon.setAttribute("viewBox", "0 0 24 24");
            icon.style.color = "#0078d4";
            icon.innerHTML = '<path d="M2 3h9v8H2zM13 3h9v8h-9zM2 13h9v8H2zM13 13h9v8h-9z"></path>';
          }
        }
      });
    }

    function activateSlide(index) {
      if (!shots.length) return;
      const next = (index + shots.length) % shots.length;
      const previous = activeSlide;
      activeSlide = next;
      shots.forEach((shot, shotIndex) => {
        shot.toggleAttribute("data-active", shotIndex === next);
        shot.toggleAttribute("data-leaving", shotIndex === previous && previous !== next);
      });
      titles.forEach((title, titleIndex) => {
        title.toggleAttribute("data-active", titleIndex === next);
        title.toggleAttribute("data-leaving", titleIndex === previous && previous !== next);
      });
      tabs.forEach((tab, tabIndex) => tab.setAttribute("aria-pressed", String(tabIndex === next)));
      progressBars.forEach((bar, barIndex) => bar.toggleAttribute("data-active", barIndex === next));
      window.setTimeout(() => {
        shots.forEach((shot) => shot.removeAttribute("data-leaving"));
        titles.forEach((title) => title.removeAttribute("data-leaving"));
      }, 650);
    }

    if (shots.length) {
      activeSlide = Math.max(0, shots.findIndex((shot) => shot.hasAttribute("data-active")));
      activateSlide(activeSlide);
      tabs.forEach((tab, index) => tab.addEventListener("click", () => {
        activateSlide(index);
        if (slideTimer) window.clearInterval(slideTimer);
        slideTimer = window.setInterval(() => activateSlide(activeSlide + 1), 4500);
      }));
      if (!prefersReducedMotion && shots.length > 1) {
        slideTimer = window.setInterval(() => activateSlide(activeSlide + 1), 4500);
      }
    }

    if (prefersReducedMotion) return () => {};
    // Keep the large hero layers tied to scroll progress without replacing their layout transforms.
    return () => {
      if (!stage) return;
      const bounds = hero.getBoundingClientRect();
      const travel = Math.max(hero.offsetHeight - window.innerHeight, 1);
      const progress = clamp(-bounds.top / travel, 0, 1);
      const viewport = window.innerHeight;
      if (opening) opening.style.opacity = String(clamp(1 - progress * 3.1, 0, 1));
      if (sky) sky.style.transform = `translate3d(0, ${-progress * viewport * 0.06}px, 0)`;
      if (peak) peak.style.setProperty("--tw-translate-y", `${-progress * viewport * 0.13}px`);
      if (mist) mist.style.transform = `translate3d(0, ${-progress * viewport * 0.2}px, 0)`;
      if (product) {
        const productOffset = (1 - clamp(progress / 0.44, 0, 1)) * viewport * 0.8;
        product.style.setProperty("--tw-translate-y", `${productOffset}px`);
      }
      if (reveal) {
        const visible = progress > 0.52;
        reveal.classList.toggle("invisible", !visible);
        reveal.toggleAttribute("data-active", visible);
        reveal.style.opacity = String(clamp((progress - 0.5) * 8, 0, 1));
      }
      if (cue) cue.style.opacity = String(clamp(1 - progress * 4, 0, 1));
    };
  }

  function setupStory(scope) {
    const buttons = [...scope.querySelectorAll("button .step-index")]
      .map((index) => index.closest("button"))
      .filter(Boolean);
    if (buttons.length < 2) return null;

    const section = buttons[0].closest("section");
    if (!section) return null;
    section.setAttribute("data-story-container", "");
    buttons.forEach((button, index) => button.setAttribute("data-story-step", String(index)));

    const initialIndex = Math.max(0, buttons.findIndex((button) => button.getAttribute("aria-current") === "step"));
    setStoryStep(buttons, initialIndex);
    scope.querySelectorAll("button").forEach((button) => {
      if (button.textContent.replace(/\s+/g, " ").trim() === "See how it works") {
        button.setAttribute("data-story-scroll", "");
      }
    });

    // This desktop section is several viewports tall, so its scroll position selects the active step.
    return () => {
      if (window.innerWidth <= 900) return;
      const bounds = section.getBoundingClientRect();
      const travel = Math.max(section.offsetHeight - window.innerHeight, 1);
      const progress = clamp(-bounds.top / travel, 0, 1);
      setStoryStep(buttons, Math.min(buttons.length - 1, Math.floor(progress * buttons.length)));
    };
  }

  function setupPrivacy(scope) {
    const section = scope.querySelector("[data-privacy-parallax]");
    if (!section || prefersReducedMotion || window.innerWidth <= 900) return null;
    const image = section.querySelector("[data-privacy-image]");
    const items = [...section.querySelectorAll("[data-privacy-item]")];

    return () => {
      const bounds = section.getBoundingClientRect();
      const travel = Math.max(section.offsetHeight - window.innerHeight, 1);
      const progress = clamp(-bounds.top / travel, 0, 1);
      if (image) image.style.transform = `translate3d(0, ${-progress * window.innerHeight * 0.13}px, 0)`;
      items.forEach((item, index) => {
        const active = progress > 0.17 + index * 0.19;
        item.toggleAttribute("data-active", active);
        item.style.opacity = active ? "1" : "0";
        item.style.translate = active ? "0 0" : "0 1.5rem";
        item.style.filter = active ? "blur(0)" : "blur(6px)";
      });
    };
  }

  function scheduleScrollEffects(effects) {
    if (animationFrame) return;
    animationFrame = window.requestAnimationFrame(() => {
      animationFrame = 0;
      effects.forEach((effect) => effect?.());
    });
  }

  function renderRoute(path, options = {}) {
    const normalized = normalizePath(path);
    const page = pages.get(normalized);
    currentRoute = normalized;

    window.clearInterval(slideTimer);
    revealObserver?.disconnect();
    wordObserver?.disconnect();
    headerMount.innerHTML = window.__unottrSiteData.headerHtml;
    footerMount.innerHTML = window.__unottrSiteData.footerHtml;

    if (!page) {
      document.title = "Page not found · unottr";
      pageMount.innerHTML = '<main class="wrap min-h-svh py-48 text-center text-white"><p class="eyebrow">404</p><h1 class="display mt-6 text-5xl">That page is not here.</h1><a class="btn btn-inverse mt-8" href="/">Back to unottr</a></main>';
      updateNavigation("/");
      return;
    }

    document.title = page.title;
    const description = document.querySelector('meta[name="description"]');
    if (description && page.description) description.content = page.description;
    pageMount.innerHTML = page.mainHtml;
    resolvePageAssets(pageMount);
    if (normalized === "/download") {
      [...pageMount.querySelectorAll("h2")].find((heading) => heading.textContent.trim() === "Requirements")?.setAttribute("id", "requirements");
    }
    updateNavigation(normalized);

    activeScrollEffects = [setupHero(pageMount), setupStory(pageMount), setupPrivacy(pageMount)].filter(Boolean);
    setupReveals(pageMount);
    scheduleScrollEffects(activeScrollEffects);

    if (options.scrollTo) {
      scrollToTop();
      window.requestAnimationFrame(() => {
        const anchorId = options.scrollTo.replace(/^#/, "");
        document.getElementById(anchorId)?.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth" });
      });
    } else if (options.preserveScroll !== true) {
      scrollToTop();
    }
    smoothScroll?.resize();
    document.dispatchEvent(new CustomEvent("unottr:route-change", { detail: { path: normalized } }));
  }

  document.addEventListener("click", (event) => {
    const menuToggle = event.target.closest("[data-menu-toggle]");
    if (menuToggle) {
      const expanded = menuToggle.getAttribute("aria-expanded") !== "true";
      menuToggle.setAttribute("aria-expanded", String(expanded));
      document.getElementById(menuToggle.getAttribute("aria-controls"))?.toggleAttribute("data-open", expanded);
      return;
    }

    const storyScroll = event.target.closest("[data-story-scroll]");
    if (storyScroll) {
      event.preventDefault();
      const section = pageMount.querySelector("[data-story-container]");
      if (section) {
        if (smoothScroll) smoothScroll.scrollTo(section, { offset: 0 });
        else section.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth" });
      }
      return;
    }

    const storyStep = event.target.closest("[data-story-step]");
    if (storyStep) {
      const section = storyStep.closest("[data-story-container]");
      if (!section) return;
      const buttons = [...section.querySelectorAll("[data-story-step]")];
      const index = Number(storyStep.getAttribute("data-story-step"));
      setStoryStep(buttons, index);
      if (window.innerWidth > 900) {
        const travel = Math.max(section.offsetHeight - window.innerHeight, 1);
        const progress = (index + 0.5) / buttons.length;
        const target = window.scrollY + section.getBoundingClientRect().top + progress * travel;
        if (smoothScroll) smoothScroll.scrollTo(target, { onComplete: () => setStoryStep(buttons, index) });
        else window.scrollTo({ top: target, behavior: prefersReducedMotion ? "auto" : "smooth" });
      }
      return;
    }

    const disclosure = event.target.closest('button[aria-expanded][aria-controls]');
    if (disclosure) {
      const expanded = disclosure.getAttribute("aria-expanded") !== "true";
      disclosure.setAttribute("aria-expanded", String(expanded));
      const panel = document.getElementById(disclosure.getAttribute("aria-controls"));
      if (!panel) {
        disclosure.setAttribute("aria-expanded", "false");
        if (currentRoute === "/download") {
          const instructions = [...pageMount.querySelectorAll("h2")].find((heading) => heading.textContent.trim() === "First launch");
          if (instructions && smoothScroll) smoothScroll.scrollTo(instructions, { offset: -32 });
          else instructions?.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth" });
        } else {
          navigateToRoute("/download", { scrollTo: "#requirements" });
        }
        return;
      }
      if (panel) {
        panel.hidden = !expanded;
        panel.toggleAttribute("data-open", expanded);
      }
      return;
    }

    const link = event.target.closest("a[href]");
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target || link.hasAttribute("download")) return;

    const rawHref = link.getAttribute("href");
    if (rawHref.startsWith("#") && !rawHref.startsWith("#/")) {
      event.preventDefault();
      const target = document.getElementById(rawHref.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth" });
        target.focus({ preventScroll: true });
      }
      return;
    }

    let url;
    try {
      url = new URL(link.href, window.location.href);
    } catch {
      return;
    }
    if (url.origin !== window.location.origin) return;
    const path = normalizePath(url.pathname);
    if (!pages.has(path)) return;

    event.preventDefault();
    navigateToRoute(path, { scrollTo: url.hash });
  });

  window.addEventListener("popstate", () => renderRoute(routeFromLocation()));
  window.addEventListener("hashchange", () => {
    const path = routeFromLocation();
    if (path !== currentRoute) renderRoute(path);
  });
  window.addEventListener("scroll", () => scheduleScrollEffects(activeScrollEffects), { passive: true });
  window.addEventListener("resize", () => scheduleScrollEffects(activeScrollEffects), { passive: true });

  let activeScrollEffects = [];

  async function start() {
    // Hash routes keep every page reloadable on a basic static file server.
    const response = await fetch(`${appBasePath}content/site-data.json`);
    if (!response.ok) throw new Error(`Could not load local route content (${response.status}).`);
    const siteData = await response.json();
    if (!Array.isArray(siteData.routes) || !siteData.headerHtml || !siteData.footerHtml) {
      throw new Error("The local route data is incomplete.");
    }
    window.__unottrSiteData = siteData;
    pages = new Map(siteData.routes.map((page) => [normalizePath(page.path), page]));

    if (!prefersReducedMotion && window.Lenis) {
      smoothScroll = new window.Lenis({ autoRaf: true, smoothWheel: true });
      smoothScroll.on("scroll", () => scheduleScrollEffects(activeScrollEffects));
    }

    const path = routeFromLocation();
    renderRoute(path);
  }

  start().catch((error) => {
    console.error("unottr could not initialize the local site.", error);
    pageMount.innerHTML = '<main class="wrap min-h-svh py-40 text-center text-white"><p class="eyebrow">Unable to load the page</p><p class="mt-4">Check that you are serving this folder over HTTP and that content/site-data.json is available.</p></main>';
  });
})();
