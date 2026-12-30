/* TabView Pro waitlist form: posts JSON to /api/waitlist, shows result inline. */
(function () {
  var form = document.getElementById("waitlist-form");
  if (!form) return;
  var status = document.getElementById("waitlist-status");
  var button = form.querySelector('button[type="submit"]');

  function show(message, ok) {
    status.textContent = message;
    status.className = "waitlist-status " + (ok ? "ok" : "error");
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var email = document.getElementById("waitlist-email").value.trim();
    var phone = document.getElementById("waitlist-phone").value.trim();
    var consent = document.getElementById("waitlist-consent").checked;
    var company = document.getElementById("waitlist-company").value;

    if (!email) { show("Please enter your email address.", false); return; }
    if (!consent) { show("Please check the box to agree to email updates about TabView Pro.", false); return; }

    button.disabled = true;
    show("Joining the waitlist…", true);
    fetch("/api/waitlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, phone: phone || undefined, consent: consent, company: company })
    })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          return { status: res.status, data: data };
        });
      })
      .then(function (result) {
        if (result.status >= 200 && result.status < 300) {
          form.reset();
          show("You're on the list. We'll email you once when Pro is ready.", true);
        } else {
          show(result.data.error || "Something went wrong. Please try again.", false);
        }
      })
      .catch(function () {
        show("Could not reach the waitlist. Please check your connection and try again.", false);
      })
      .finally(function () { button.disabled = false; });
  });
})();
