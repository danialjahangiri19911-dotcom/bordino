package co.bordino.lottery

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import com.getcapacitor.PluginCall
import ir.cafebazaar.poolakey.Payment
import ir.cafebazaar.poolakey.request.PurchaseRequest

/**
 * A see-through screen that runs Bazaar's payment page and closes (Poolakey needs an activity's
 * result registry). One payment at a time; its call is answered exactly once.
 */
class BazaarPayActivity : ComponentActivity() {

    companion object {
        private var call: PluginCall? = null
        private var payment: Payment? = null
        private var productId: String = ""
        private var payload: String? = null

        fun start(host: Activity, call: PluginCall, payment: Payment, productId: String, payload: String?) {
            this.call?.reject("خرید دیگری در جریان است", "busy")
            this.call = call
            this.payment = payment
            this.productId = productId
            this.payload = payload
            host.startActivity(Intent(host, BazaarPayActivity::class.java))
        }

        private fun answer(block: (PluginCall) -> Unit) {
            val c = call ?: return
            call = null
            block(c)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val pay = payment
        if (pay == null || call == null) {
            finish()
            return
        }
        pay.purchaseProduct(activityResultRegistry, PurchaseRequest(productId, payload)) {
            purchaseSucceed { info ->
                answer { it.resolve(BazaarBillingPlugin.purchaseJson(info)) }
                finish()
            }
            purchaseCanceled {
                answer { it.reject("پرداخت لغو شد", "cancelled") }
                finish()
            }
            purchaseFailed { e ->
                answer { it.reject("پرداخت انجام نشد: ${e.message}", "failed") }
                finish()
            }
            failedToBeginFlow { e ->
                answer { it.reject("صفحهٔ پرداخت بازار باز نشد: ${e.message}", "failed") }
                finish()
            }
        }
    }

    override fun onDestroy() {
        // Closed without an answer (e.g. the system ended it): the site settles it through «pending».
        if (isFinishing) answer { it.reject("پرداخت ناتمام ماند", "interrupted") }
        super.onDestroy()
    }
}
