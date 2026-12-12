function clearCustomerName() {
  selectedTable = "";
  customCustomerName = "";
  var inputEl = document.getElementById('customerNameInput');
  if (inputEl) {
    inputEl.value = "";
    inputEl.blur();
  }
  hideInlineNotice('customerInlineNotice');
  saveCustomerState();
  updateCustomerUI();
}