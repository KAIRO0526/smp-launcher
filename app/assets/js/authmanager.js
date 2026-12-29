/**
 * AuthManager
 * 
 * This module aims to abstract login procedures. Results from Microsoft's REST api
 * are retrieved through helios-core. These results are processed and stored, if
 * applicable, in the config using the ConfigManager. All login procedures should
 * be made through this module.
 * 
 * @module authmanager
 */
// Requirements
const ConfigManager          = require('./configmanager')
const { LoggerUtil }         = require('helios-core')
const { RestResponseStatus } = require('helios-core/common')
const { MicrosoftAuth, MicrosoftErrorCode } = require('helios-core/microsoft')
const { AZURE_CLIENT_ID }    = require('./ipcconstants')
const Lang = require('./langloader')

const log = LoggerUtil.getLogger('AuthManager')

// Error messages

// OAuth errors which mean that the app registration on Azure is not correct.
// See https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow
const APP_CONFIG_ERRORS = ['invalid_request', 'unauthorized_client', 'invalid_client', 'invalid_scope', 'unsupported_response_type']

/**
 * Get the message to display for a failed request of the auth flow.
 * 
 * @param {Object} response The failed MicrosoftResponse from helios-core.
 * @returns {{title: string, desc: string}} The displayable error.
 */
function microsoftErrorDisplayable({ microsoftErrorCode, error }) {
    switch (microsoftErrorCode) {
        case MicrosoftErrorCode.NO_PROFILE:
            return {
                title: Lang.queryJS('auth.microsoft.error.noProfileTitle'),
                desc: Lang.queryJS('auth.microsoft.error.noProfileDesc')
            }
        case MicrosoftErrorCode.NO_XBOX_ACCOUNT:
            return {
                title: Lang.queryJS('auth.microsoft.error.noXboxAccountTitle'),
                desc: Lang.queryJS('auth.microsoft.error.noXboxAccountDesc')
            }
        case MicrosoftErrorCode.XBL_BANNED:
            return {
                title: Lang.queryJS('auth.microsoft.error.xblBannedTitle'),
                desc: Lang.queryJS('auth.microsoft.error.xblBannedDesc')
            }
        case MicrosoftErrorCode.UNDER_18:
            return {
                title: Lang.queryJS('auth.microsoft.error.under18Title'),
                desc: Lang.queryJS('auth.microsoft.error.under18Desc')
            }
    }

    // helios-core reports everything else as unknown, so look at the error itself.
    const response = error?.response
    if(response == null) {
        // A failed connection always has a code, ex. ENOTFOUND. There is no error at all after a timeout.
        return error == null || error.code != null ? exports.networkErrorDisplayable() : unknownErrorDisplayable(error.name)
    }
    if(response.body?.XErr != null) {
        return {
            title: Lang.queryJS('auth.microsoft.error.xboxCheckTitle'),
            desc: Lang.queryJS('auth.microsoft.error.xboxCheckDesc', { code: `XErr-${response.body.XErr}` })
        }
    }
    if(response.requestUrl === MicrosoftAuth.TOKEN_ENDPOINT && response.body?.error != null) {
        return exports.oauthErrorDisplayable(response.body.error)
    }
    // Mojang rejects every login of an app which it has not approved yet.
    if(response.statusCode === 403 && response.requestUrl === MicrosoftAuth.MC_AUTH_ENDPOINT) {
        return {
            title: Lang.queryJS('auth.microsoft.error.notApprovedTitle'),
            desc: Lang.queryJS('auth.microsoft.error.notApprovedDesc')
        }
    }
    if(response.statusCode === 429) {
        return {
            title: Lang.queryJS('auth.microsoft.error.tooManyAttemptsTitle'),
            desc: Lang.queryJS('auth.microsoft.error.tooManyAttemptsDesc')
        }
    }
    return unknownErrorDisplayable(`HTTP-${response.statusCode}`)
}

/**
 * Get the message to display for an error which has no message of its own.
 * 
 * @param {string} code A short code which helps to find the cause.
 * @returns {{title: string, desc: string}} The displayable error.
 */
function unknownErrorDisplayable(code) {
    return {
        title: Lang.queryJS('auth.microsoft.error.unknownTitle'),
        desc: Lang.queryJS('auth.microsoft.error.unknownDesc', { code })
    }
}

/**
 * Get the message to display if a server could not be reached.
 * 
 * @returns {{title: string, desc: string}} The displayable error.
 */
exports.networkErrorDisplayable = function() {
    return {
        title: Lang.queryJS('auth.microsoft.error.networkTitle'),
        desc: Lang.queryJS('auth.microsoft.error.networkDesc')
    }
}

/**
 * Get the message to display for an OAuth error from Microsoft.
 * 
 * @param {string} error The OAuth error code, ex. access_denied.
 * @returns {{title: string, desc: string}} The displayable error.
 */
exports.oauthErrorDisplayable = function(error) {
    if(error === 'access_denied') {
        return {
            title: Lang.queryJS('auth.microsoft.error.accessDeniedTitle'),
            desc: Lang.queryJS('auth.microsoft.error.accessDeniedDesc')
        }
    }
    if(APP_CONFIG_ERRORS.includes(error)) {
        return {
            title: Lang.queryJS('auth.microsoft.error.appConfigTitle'),
            desc: Lang.queryJS('auth.microsoft.error.appConfigDesc', { code: error })
        }
    }
    // The error can come from an URL and is displayed as HTML, so only accept a plain code.
    return unknownErrorDisplayable(/^\w+$/.test(error) ? error : 'OAuth')
}

// Functions

const AUTH_MODE = { FULL: 0, MS_REFRESH: 1, MC_REFRESH: 2 }

// The maximum time (ms) to wait for each request of a new login.
const LOGIN_REQUEST_TIMEOUT = 15000

/**
 * Resolve to a failed response if a request takes too long. The requests of helios-core
 * have no timeout, so the user could be stuck on the waiting screen forever.
 * 
 * @param {Promise.<Object>} request The pending MicrosoftResponse from helios-core.
 * @returns {Promise.<Object>} The response of the request, or a failed one without details.
 */
function withLoginTimeout(request) {
    let timer
    const timeout = new Promise(resolve => {
        timer = setTimeout(() => {
            log.error('No response from the server, giving up on this login.')
            resolve({ responseStatus: RestResponseStatus.ERROR, microsoftErrorCode: MicrosoftErrorCode.UNKNOWN })
        }, LOGIN_REQUEST_TIMEOUT)
    })
    return Promise.race([request, timeout]).finally(() => clearTimeout(timer))
}

/**
 * Perform the full MS Auth flow in a given mode.
 * 
 * AUTH_MODE.FULL = Full authorization for a new account.
 * AUTH_MODE.MS_REFRESH = Full refresh authorization.
 * AUTH_MODE.MC_REFRESH = Refresh of the MC token, reusing the MS token.
 * 
 * @param {string} entryCode FULL-AuthCode. MS_REFRESH=refreshToken, MC_REFRESH=accessToken
 * @param {*} authMode The auth mode.
 * @returns An object with all auth data. AccessToken object will be null when mode is MC_REFRESH.
 */
async function fullMicrosoftAuthFlow(entryCode, authMode) {
    // A failed refresh logs the user out, so do not give up on a slow one.
    const send = authMode === AUTH_MODE.FULL ? withLoginTimeout : request => request
    try {

        let accessTokenRaw
        let accessToken
        if(authMode !== AUTH_MODE.MC_REFRESH) {
            const accessTokenResponse = await send(MicrosoftAuth.getAccessToken(entryCode, authMode === AUTH_MODE.MS_REFRESH, AZURE_CLIENT_ID))
            if(accessTokenResponse.responseStatus === RestResponseStatus.ERROR) {
                return Promise.reject(microsoftErrorDisplayable(accessTokenResponse))
            }
            accessToken = accessTokenResponse.data
            accessTokenRaw = accessToken.access_token
        } else {
            accessTokenRaw = entryCode
        }
        
        const xblResponse = await send(MicrosoftAuth.getXBLToken(accessTokenRaw))
        if(xblResponse.responseStatus === RestResponseStatus.ERROR) {
            return Promise.reject(microsoftErrorDisplayable(xblResponse))
        }
        const xstsResonse = await send(MicrosoftAuth.getXSTSToken(xblResponse.data))
        if(xstsResonse.responseStatus === RestResponseStatus.ERROR) {
            return Promise.reject(microsoftErrorDisplayable(xstsResonse))
        }
        const mcTokenResponse = await send(MicrosoftAuth.getMCAccessToken(xstsResonse.data))
        if(mcTokenResponse.responseStatus === RestResponseStatus.ERROR) {
            return Promise.reject(microsoftErrorDisplayable(mcTokenResponse))
        }
        const mcProfileResponse = await send(MicrosoftAuth.getMCProfile(mcTokenResponse.data.access_token))
        if(mcProfileResponse.responseStatus === RestResponseStatus.ERROR) {
            return Promise.reject(microsoftErrorDisplayable(mcProfileResponse))
        }
        return {
            accessToken,
            accessTokenRaw,
            xbl: xblResponse.data,
            xsts: xstsResonse.data,
            mcToken: mcTokenResponse.data,
            mcProfile: mcProfileResponse.data
        }
    } catch(err) {
        log.error(err)
        return Promise.reject(unknownErrorDisplayable(err.name))
    }
}

/**
 * Calculate the expiry date. Advance the expiry time by 10 seconds
 * to reduce the liklihood of working with an expired token.
 * 
 * @param {number} nowMs Current time milliseconds.
 * @param {number} epiresInS Expires in (seconds)
 * @returns 
 */
function calculateExpiryDate(nowMs, epiresInS) {
    return nowMs + ((epiresInS-10)*1000)
}

/**
 * Add a Microsoft account. This will pass the provided auth code to Mojang's OAuth2.0 flow.
 * The resultant data will be stored as an auth account in the configuration database.
 * 
 * @param {string} authCode The authCode obtained from microsoft.
 * @returns {Promise.<Object>} Promise which resolves the resolved authenticated account object.
 */
exports.addMicrosoftAccount = async function(authCode) {

    const fullAuth = await fullMicrosoftAuthFlow(authCode, AUTH_MODE.FULL)

    // Advance expiry by 10 seconds to avoid close calls.
    const now = new Date().getTime()

    const ret = ConfigManager.addMicrosoftAuthAccount(
        fullAuth.mcProfile.id,
        fullAuth.mcToken.access_token,
        fullAuth.mcProfile.name,
        calculateExpiryDate(now, fullAuth.mcToken.expires_in),
        fullAuth.accessToken.access_token,
        fullAuth.accessToken.refresh_token,
        calculateExpiryDate(now, fullAuth.accessToken.expires_in)
    )
    ConfigManager.save()

    return ret
}

/**
 * Remove a Microsoft account. It is expected that the caller will invoke the OAuth logout
 * through the ipc renderer.
 * 
 * @param {string} uuid The UUID of the account to be removed.
 * @returns {Promise.<void>} Promise which resolves to void when the action is complete.
 */
exports.removeMicrosoftAccount = async function(uuid){
    try {
        ConfigManager.removeAuthAccount(uuid)
        ConfigManager.save()
        return Promise.resolve()
    } catch (err){
        log.error('Error while removing account', err)
        return Promise.reject(err)
    }
}

/**
 * Validate the selected account with Microsoft's authserver. If the account is not valid,
 * we will attempt to refresh the access token and update that value. If that fails, a
 * new login will be required.
 * 
 * @returns {Promise.<boolean>} Promise which resolves to true if the access token is valid,
 * otherwise false.
 */
async function validateSelectedMicrosoftAccount(){
    const current = ConfigManager.getSelectedAccount()
    const now = new Date().getTime()
    const mcExpiresAt = current.expiresAt
    const mcExpired = now >= mcExpiresAt

    if(!mcExpired) {
        return true
    }

    // MC token expired. Check MS token.

    const msExpiresAt = current.microsoft.expires_at
    const msExpired = now >= msExpiresAt

    if(msExpired) {
        // MS expired, do full refresh.
        try {
            const res = await fullMicrosoftAuthFlow(current.microsoft.refresh_token, AUTH_MODE.MS_REFRESH)

            ConfigManager.updateMicrosoftAuthAccount(
                current.uuid,
                res.mcToken.access_token,
                res.accessToken.access_token,
                res.accessToken.refresh_token,
                calculateExpiryDate(now, res.accessToken.expires_in),
                calculateExpiryDate(now, res.mcToken.expires_in)
            )
            ConfigManager.save()
            return true
        } catch(_err) {
            return false
        }
    } else {
        // Only MC expired, use existing MS token.
        try {
            const res = await fullMicrosoftAuthFlow(current.microsoft.access_token, AUTH_MODE.MC_REFRESH)

            ConfigManager.updateMicrosoftAuthAccount(
                current.uuid,
                res.mcToken.access_token,
                current.microsoft.access_token,
                current.microsoft.refresh_token,
                current.microsoft.expires_at,
                calculateExpiryDate(now, res.mcToken.expires_in)
            )
            ConfigManager.save()
            return true
        }
        catch(_err) {
            return false
        }
    }
}

/**
 * Validate the selected auth account.
 * 
 * @returns {Promise.<boolean>} Promise which resolves to true if the access token is valid,
 * otherwise false.
 */
exports.validateSelected = async function(){
    return await validateSelectedMicrosoftAccount()
}
