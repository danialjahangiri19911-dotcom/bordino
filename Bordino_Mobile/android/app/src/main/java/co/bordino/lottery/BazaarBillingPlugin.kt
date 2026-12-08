package co.bordino.lottery

import android.content.pm.PackageManager
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import ir.cafebazaar.poolakey.Connection
import ir.cafebazaar.poolakey.ConnectionState
import ir.cafebazaar.poolakey.Payment
import ir.cafebazaar.poolakey.config.PaymentConfiguration
import ir.cafebazaar.poolakey.config.SecurityCheck
import ir.cafebazaar.poolakey.entity.PurchaseInfo

/**
 * Coins bought through Cafe Bazaar's in-app payment (2026-12-08), for the copy of the app installed
 * from Bazaar (its rules: a digital item sold inside the app is paid through Bazaar). Bazaar's own
 * library (Poolakey) does the payment; this plugin only hands the site the signed purchase. The site
 * sends it to our server, which checks Bazaar's signature and credits the coins once, and only then
 * asks this plugin to consume it — an unconsumed purchase is offered again by «pending», so a payment
 * is never lost if the app closes in between.
 */
@CapacitorPlugin(name = "BazaarBilling")
class BazaarBillingPlugin : Plugin() {

    companion object {
        /** The app's RSA public key from Bazaar's developer panel (public: it only checks signatures). */
        const val RSA_PUBLIC_KEY = "MIHNMA0GCSqGSIb3DQEBAQUAA4G7ADCBtwKBrwCo6YAhEty6OXWuL0q/08zpc/smetDbvp8qh2UW+75X/0mTi2Ab9S7gXXoAss363h5UIQRo0+Fu10+ioXrd5XEk7Lfp5poNJx1Y5/GTvr9JSQg36VsTquqIXvL5LDNUnb1fnuNgKEqpnarJ50SoU0Omw3Zt3J245f9tJ29n4qHPvzN3/XAaP9iDxrSl05sdhDdvlE/w/iJLPOX4HtNbmrYOUNL1QN8mpjqyWycFjQsCAwEAAQ=="
        const val BAZAAR_PACKAGE = "com.farsitel.bazaar"
        private var payment: Payment? = null
        private var connection: Connection? = null

        fun purchaseJson(p: PurchaseInfo): JSObject = JSObject().apply {
            put("productId", p.productId)
            put("purchaseToken", p.purchaseToken)
            put("orderId", p.orderId)
            put("originalJson", p.originalJson)
            put("signature", p.dataSignature)
        }
    }

    private fun connected(call: PluginCall, block: (Payment) -> Unit) {
        val pay = payment ?: Payment(
            context = context.applicationContext,
            config = PaymentConfiguration(localSecurityCheck = SecurityCheck.Enable(rsaPublicKey = RSA_PUBLIC_KEY)),
        ).also { payment = it }
        if (connection?.getState() == ConnectionState.Connected) {
            block(pay)
            return
        }
        var answered = false
        connection = pay.connect {
            connectionSucceed {
                if (!answered) {
                    answered = true
                    block(pay)
                }
            }
            connectionFailed {
                if (!answered) {
                    answered = true
                    call.reject("بازار در دسترس نیست: ${it.message}", "unavailable")
                }
            }
            disconnected { connection = null }
        }
    }

    /** Bazaar is installed (the payment needs the Bazaar app on the phone). */
    @PluginMethod
    fun available(call: PluginCall) {
        val installed = try {
            context.packageManager.getPackageInfo(BAZAAR_PACKAGE, 0)
            true
        } catch (e: PackageManager.NameNotFoundException) {
            false
        }
        call.resolve(JSObject().put("available", installed))
    }

    /** Pays one product ({productId, payload}) on Bazaar's page; resolves with the signed purchase. */
    @PluginMethod
    fun purchase(call: PluginCall) {
        val productId = call.getString("productId")
        if (productId.isNullOrBlank()) {
            call.reject("productId لازم است", "invalid")
            return
        }
        val payload = call.getString("payload")
        connected(call) { pay ->
            val host = activity
            if (host == null) call.reject("صفحهٔ برنامه آماده نیست", "no_activity")
            else BazaarPayActivity.start(host, call, pay, productId, payload)
        }
    }

    /** After our server has credited it: the purchase is used up (it can be bought again). */
    @PluginMethod
    fun consume(call: PluginCall) {
        val token = call.getString("purchaseToken")
        if (token.isNullOrBlank()) {
            call.reject("purchaseToken لازم است", "invalid")
            return
        }
        connected(call) { pay ->
            pay.consumeProduct(token) {
                consumeSucceed { call.resolve() }
                consumeFailed { call.reject("مصرف خرید انجام نشد: ${it.message}", "consume_failed") }
            }
        }
    }

    /** Paid but not yet consumed (the app closed before our server answered): to settle them now. */
    @PluginMethod
    fun pending(call: PluginCall) {
        connected(call) { pay ->
            pay.getPurchasedProducts {
                querySucceed { list ->
                    val items = JSArray()
                    list.forEach { items.put(purchaseJson(it)) }
                    call.resolve(JSObject().put("purchases", items))
                }
                queryFailed { call.reject("فهرست خریدها از بازار نیامد: ${it.message}", "query_failed") }
            }
        }
    }
}
