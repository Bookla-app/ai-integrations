# Site builders, and the Content Security Policy

Where the widget's code goes in each site builder. The steps are those of Bookla's no-code guides (`https://docs.bookla.com/docs/development/no-code/`); the builders rename menus now and then, so when a label differs, go by the guide's video or the builder's own help. Nothing here is more than those guides confirm.

"The widget's code" is the whole block from `../SKILL.md`, step 4: the container, the script tag with the pinned URL, and the init script, with the real values in it.

## Plain HTML

Put the container where the booking belongs, inside the page's content column. Put the script tag and the init script right after the container, or at the end of `<body>`. On several pages, load the script once per page.

## WordPress

The guide uses the free **WPCode** plugin; another code-snippet plugin works the same way. WordPress.com's free plans cannot add plugins: the guide covers the Business and Commerce plans and self-hosted WordPress.

1. Dashboard → **Plugins** → **Add Plugin**. Search for **WPCode**, click **Install Now**, then **Activate**.
2. **Code Snippets** → **Add New** → **Add Custom Snippet** → **Universal Snippet**.
3. Paste the widget's code and click **Save Snippet**.
4. Below the code, under **Shortcode**, copy the shortcode. Set the snippet to active and click **Update**.
5. **Appearance** → **Editor**. Click **+**, choose **Shortcode**, paste the shortcode where the widget goes, and click **Save**.

For a service's own page, make one snippet per service (each with its `serviceId`) and put each shortcode on its page.

## Wix

1. In the editor, scroll to where the widget goes. Click **Add Section**, then **Add Elements**.
2. Choose **Embed code**, then **Embed HTML** (or **Custom code**).
3. Paste the widget's code. Resize the element so the widget fits; give it enough height for the calendar and the details form.
4. **Save**, then **Preview**, and walk to the details step.

Wix shows an **Embed HTML** element inside a frame. Payment pages do not open inside frames, and the widget sends the customer to the payment page in the frame it runs in. Before relying on it for a service with online payment, book that service once in the preview and check that the payment page opens; if it does not, tell the user, and keep the widget to services without online payment there.

## Shopify

1. **Online Store** → **Themes**. Click **•••**, then **Edit code**.
2. In the **Sections** folder, click **Add a new section**. Choose **Liquid**, name it (for example `bookla-widget`), and click **Done**.
3. Delete the default code and paste the widget's code between `{% raw %}` and `{% endraw %}`. A section is a Liquid file: without them Liquid reads `{{date}}`, `{{time}}` and `{{email}}` in the success and pending texts as its own variables and leaves them empty. Below it, add this block, which names the section and lets it be added from the theme editor:

   ```liquid
   {% schema %}
   {
     "name": "Bookla Widget",
     "settings": [],
     "presets": [
       {
         "name": "Bookla Widget"
       }
     ]
   }
   {% endschema %}
   ```

4. **Save**, then **Exit**. Click **Customize**, **Add section**, choose **Bookla Widget**, and **Save**.
5. **View your store** and walk to the details step.

## Webflow

Bookla's Webflow guide uses the **Bookla app** for Webflow, not this script: it places the widget on the canvas and themes it in its own panel.

1. Install the app: Webflow's Apps panel (or its marketplace), search **Bookla**, **Install**, and authorize the project.
2. Open the page in the Designer, then open the Bookla app.
3. In **Bookla API**, choose the region and enter the company ID, the service ID and a **website key** (`../SKILL.md`, step 1). Never a key from the dashboard's API keys page, although Bookla's Webflow guide says to make one there: that is a standard key, and the app publishes it in the site.
4. Theme it in the app's **Theme** section, using the site's colours, font and radius.
5. **Add to Canvas**, then publish.

The guide does not describe pasting this script into Webflow. Point the user to the app; if they want the script anyway, say that Bookla's guide does not cover it and the steps are Webflow's own custom-code steps.

## Framer

Bookla's Framer guide uses the **Bookla plugin** for Framer, with a component per service type (fixed, flexible, group, ticket), not this script.

1. Open the plugin from the Framer Marketplace ("Open Plugin in…") or the **Plugins** panel (search **Bookla**).
2. Open the page and drag the component for the service's type onto the canvas.
3. Set its company, service and a **website key** (`../SKILL.md`, step 1; never a key from the dashboard's API keys page), and its colours, font and spacing in Framer's right panel.

The guide does not describe pasting this script into Framer. Point the user to the plugin, as for Webflow.

Whether the Webflow app and the Framer plugin work with a website key has not been checked yet (they were built when only standard keys existed). Tell the user to check that the widget lists their services after entering the website key; if it does not, they should ask Bookla rather than use a standard key.

## Content Security Policy

Most sites have no Content Security Policy. Look for one in a `Content-Security-Policy` response header (the host's or framework's headers config: `_headers`, `netlify.toml`, `vercel.json`, `next.config.*`, the server config) or a `<meta http-equiv="Content-Security-Policy">` tag. If the site has one, it must allow:

| Directive | Add | Why |
|---|---|---|
| `script-src` | `https://bookla.pages.dev` | The widget's script |
| `script-src` | the init script: move it to a file on the site (`/js/bookla-widget.js`, covered by `'self'`), or allow it by nonce or hash | An inline `<script>` is refused without `'unsafe-inline'` |
| `connect-src` | `https://eu.bookla.com` or `https://us.bookla.com` (the company's region) | The API |
| `style-src` | `'unsafe-inline'` | The widget adds `<style>` elements (its loading spinner and step animations) and cannot take a nonce |
| `img-src` | `data:` | The add-ons drop-down arrow is an inline image |

Add only what is missing, to the directive that applies (`default-src` when the directive is absent). The payment page is a page change, not a request, and needs nothing.
