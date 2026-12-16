const signup = document.querySelector('#signup');
const feedback = document.querySelector('#feedback');
const submit = signup.querySelector('button');

function showMessage(message, error = false) {
  feedback.textContent = message;
  feedback.classList.toggle('error', error);
}

window.betaCheckFailed = () => {
  showMessage('Security check unavailable. Refresh the page and try again.', true);
};

signup.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled) return;
  const fields = new FormData(signup);
  const token = fields.get('cf-turnstile-response');
  if (!token) {
    showMessage('Please wait for the security check, then try again.', true);
    return;
  }
  submit.disabled = true;
  showMessage('Sending your request…');
  try {
    const response = await fetch(signup.action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: fields.get('email'), updates: fields.get('updates'), website: fields.get('website'), token }),
      signal: AbortSignal.timeout(25000),
    });
    const result = await response.json();
    showMessage(result.message, !response.ok);
    if (response.ok) {
      signup.reset();
      signup.querySelector('.signup-row').hidden = true;
      window.turnstile?.remove(signup.querySelector('.cf-turnstile'));
      return;
    }
  } catch {
    showMessage('Couldn’t send your request. Check your connection and try again.', true);
  }
  submit.disabled = false;
  window.turnstile?.reset();
});
