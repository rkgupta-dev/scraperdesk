<script>
// Renders a Lucide icon by name (see src/icons.js). Decorative by default
// (aria-hidden); pass `label` when the icon alone carries meaning.
import { ICONS } from "@/icons";

export default {
  name: "AppIcon",
  functional: true,
  props: {
    name: { type: String, required: true },
    size: { type: [Number, String], default: 18 },
    strokeWidth: { type: [Number, String], default: 1.75 },
    label: { type: String, default: null },
  },
  render(h, { props, data }) {
    const node = ICONS[props.name];
    if (!node && process.env.NODE_ENV !== "production") console.warn(`Unknown icon "${props.name}"; add it to src/icons.js`);
    return h(
      "svg",
      {
        ...data,
        staticClass: ["app-icon", data.staticClass].filter(Boolean).join(" "),
        attrs: {
          xmlns: "http://www.w3.org/2000/svg",
          width: props.size,
          height: props.size,
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": props.strokeWidth,
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
          focusable: "false",
          "aria-hidden": props.label ? null : "true",
          role: props.label ? "img" : null,
          "aria-label": props.label,
          ...(data.attrs || {}),
        },
      },
      (node || []).map(([tag, attrs]) => h(tag, { attrs }))
    );
  },
};
</script>
