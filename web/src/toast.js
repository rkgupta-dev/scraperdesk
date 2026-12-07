// Same iziToast helper as outreach (src/toast.js), trimmed to what this app uses.
// Styled by the .sr-toast rules in assets/theme.css.
import "izitoast/dist/css/iziToast.min.css";
import iZtoast from "izitoast";

const base = {
  position: "topRight",
  close: true,
  icon: "",
  theme: "light",
  backgroundColor: "",
  timeout: 4000,
  transitionIn: "fadeInDown",
  transitionOut: "fadeOutUp",
};

// One line by default; pass a title to get a heading above the message.
const show = (kind, message, title, extra = {}) =>
  iZtoast[kind]({ ...base, class: `sr-toast sr-toast--${kind}`, title: title || message, message: title ? message : "", ...extra });

const toast = {
  error: (message, title) => show("error", message, title, { timeout: 6000 }),
  success: (message, title) => show("success", message, title),
};

export default toast;
