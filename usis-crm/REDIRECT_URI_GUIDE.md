## BuildingConnected App Configuration Guide
### Where to Add Redirect URIs in Autodesk Developer Console

**Step-by-Step Instructions:**

1. **🌐 Go to Your Apps**
   - URL: https://developer.autodesk.com/myapps
   - Sign in with your Autodesk account

2. **📱 Find Your BuildingConnected App**
   - Look for app with Client ID: `jgQF5fUkWTLtjAYgipB7iJa1bNkq79xlppWRO1lDVGGex24f`
   - Click on the app name to open settings

3. **⚙️ Navigate to API Settings**
   - Look for tabs like: "General", "API", "Authentication", "OAuth", or "Settings"
   - Click on the **"API"** or **"Authentication"** tab

4. **🔗 Find Redirect URIs Section**
   - Look for sections labeled:
     - "Callback URLs"
     - "Redirect URIs" 
     - "Authorized Redirect URIs"
     - "OAuth Redirect URIs"
     - "Web Origins"

5. **➕ Add These Redirect URIs:**
   ```
   http://localhost:5000/callback
   urn:ietf:wg:oauth:2.0:oob
   ```

6. **🎯 Alternative URIs (if above don't work):**
   ```
   http://localhost:8080/callback
   http://127.0.0.1:5000/callback
   oob
   ```

**📝 Common Interface Variations:**

**If you see "Callback URLs":**
- Add: `http://localhost:5000/callback`
- Add: `urn:ietf:wg:oauth:2.0:oob`

**If you see "Web Origins":**
- Add: `http://localhost:5000`
- Add: `http://127.0.0.1:5000`

**If you see "Authorized Origins":**
- Add: `http://localhost:5000`

**📊 What Each URI Does:**
- `http://localhost:5000/callback` = Local development server
- `urn:ietf:wg:oauth:2.0:oob` = "Out of band" - shows code on page
- `oob` = Short version of out-of-band

**💡 If You Can't Find Redirect URI Settings:**
1. Look for "OAuth" or "Authentication" sections
2. Check for "Advanced Settings" or "Developer Settings"
3. Try "API Keys" or "Credentials" section
4. Contact Autodesk support if needed

**🔍 Interface Search Tips:**
- Use Ctrl+F to search for: "redirect", "callback", "URI", "URL"
- Look for any text input fields near OAuth settings
- Check dropdown menus or collapsible sections

**⚠️ Important Notes:**
- Changes may take 5-10 minutes to propagate
- Some apps require approval for redirect URI changes
- Save/apply changes before testing
- Try both HTTP and HTTPS versions if one doesn't work
