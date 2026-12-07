// One look for every "are you sure?" — wraps BootstrapVue's msgBoxConfirm.
//   if (await confirmDialog(this, { title, message, okTitle, danger: true })) …
export function confirmDialog(vm, { title, message, okTitle = "Confirm", cancelTitle = "Cancel", danger = false }) {
  return vm.$bvModal.msgBoxConfirm(message, {
    title,
    okTitle,
    cancelTitle,
    okVariant: danger ? "danger" : "primary",
    cancelVariant: "outline-secondary",
    centered: true,
    size: "sm",
    footerClass: "sr-confirm-footer",
    returnFocus: document.activeElement,
  });
}
