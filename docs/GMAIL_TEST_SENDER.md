# DROPi tester email from Gmail

### Railway Pro with the existing Gmail app password

For the DROPi Railway **production** service `dropi-mobile`, select `MAIL_PROVIDER=gmail_smtp` when `SMTP_USER` is `dropi.deliveries@gmail.com` and `GMAIL_APP_PASSWORD` contains its Google app password. This route uses the existing mailbox directly over authenticated TLS to `smtp.gmail.com` on port 465. Google Cloud OAuth setup applies only to the separate `gmail` API option below. Railway [permits outbound SMTP on Pro](https://docs.railway.com/networking/outbound-networking).

Deploy the service after applying the selector and request a code from a controlled tester account through DROPi. Check its actual recipient inbox. SMTP acceptance alone confirms handoff to Gmail. To revert the selector, restore `MAIL_PROVIDER=resend` and deploy. Protect the app password in Railway service variables.

### Gmail API with OAuth


Google sends DROPi verification and recovery messages from `dropi.deliveries@gmail.com`. Gmail needs no custom domain for this sender. Only the server uses the OAuth credentials. Normal accounts receive messages at their registered email. The documented canonical role fixtures retain their existing shared recovery inbox.

## Authorize on the mailbox owner's device

1. In the [Google Cloud Console](https://console.cloud.google.com/), select or create the **DROPi** project and enable the **Gmail API**. In Google Auth Platform, configure Branding with the app name DROPi and the owner's monitored contact email. For a personal account choose an external audience. If publishing status is **Testing**, add `dropi.deliveries@gmail.com` as a test user. External testers receiving a code do not need Google OAuth access to the project.
2. In Data Access, add `https://www.googleapis.com/auth/gmail.send`. The helper also requests `openid` and `email` so it can check the identity and verified address before saving credentials. These identity permissions do not provide mailbox read access. In **Clients**, create a **Desktop app** OAuth client and download its JSON to the owner's device. Keep it private. Move it out of Downloads into private user storage and restrict its permissions. Do not copy it into this repository.
3. Run this command from the DROPi checkout in a local terminal with Python 3.9+ and a browser. On Android, use Termux and open the consent screen in the phone's browser. The browser and terminal must be on the same device for the loopback callback.

   ```sh
   python3 scripts/mail/authorize-gmail.py --client "$HOME/dropi-google-client.json"
   ```

   Choose `dropi.deliveries@gmail.com` in Google. The helper uses PKCE and a random state on `127.0.0.1`. After verifying the sender, it writes `$HOME/.dropi-gmail/credentials.json` with mode `0600` in a `0700` directory outside the checkout. The refresh token and client secret stay out of terminal output. A later successful authorization replaces the private local file atomically.

## Stage and activate in production

On the same device, sign in to a current [Railway CLI](https://docs.railway.com/cli) with access to the DROPi project. Stage the three values with the command below. It explicitly targets DROPi / production / dropi-mobile and supplies secret values through stdin. Staging does not change `MAIL_PROVIDER` or deploy code. You can repeat this command after a partial staging failure.

```sh
python3 scripts/mail/authorize-gmail.py --stage
```

Once the Gmail-capable revision is deployed and all three credentials are staged, set `MAIL_PROVIDER=gmail` on the **dropi-mobile** production service and deploy the variable change. Register a controlled tester at an authorized inbox, receive the code there, enter it in the app, then sign out and back in. The provider's message ID confirms acceptance. Confirm receipt and a verified profile separately. Keep real codes and credentials out of evidence.

Existing deployments select Resend when `MAIL_PROVIDER` is absent or set to `resend`. An incomplete Gmail configuration fails the send instead of routing the same code through another provider. To roll back, restore `MAIL_PROVIDER=resend` and deploy. Its `resend.dev` test sender can only reach the Resend account owner's inbox.

Google normally limits refresh tokens for **External / Testing** to seven days when Gmail sending is authorized. Reauthorize and restage for another pilot window. Check Google publishing, verification and account sending limits before using the mailbox for ongoing public delivery.

[Google desktop authorization](https://developers.google.com/identity/protocols/oauth2/native-app) · [Refresh token expiration](https://developers.google.com/identity/protocols/oauth2#expiration) · [Gmail sending](https://developers.google.com/workspace/gmail/api/guides/sending) · [Railway variables](https://docs.railway.com/cli/variable)
