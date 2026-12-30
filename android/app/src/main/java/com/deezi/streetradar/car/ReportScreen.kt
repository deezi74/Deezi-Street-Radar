package com.deezi.streetradar.car

import androidx.car.app.CarContext
import androidx.car.app.CarToast
import androidx.car.app.Screen
import androidx.car.app.model.Action
import androidx.car.app.model.CarColor
import androidx.car.app.model.ItemList
import androidx.car.app.model.ListTemplate
import androidx.car.app.model.MessageTemplate
import androidx.car.app.model.Row
import androidx.car.app.model.Template
import com.deezi.streetradar.core.*

/** One tap reports police, an accident, a camera, road work or a hazard where the car is now. */
class ReportScreen(ctx: CarContext) : Screen(ctx) {
    override fun onGetTemplate(): Template {
        val list = ItemList.Builder()
        for (t in ReportType.values()) {
            list.addItem(Row.Builder().setTitle(t.label)
                .setImage(Icons.car(Icons.report(t)))
                .setOnClickListener { send(t) }.build())
        }
        return ListTemplate.Builder().setTitle("Report here").setHeaderAction(Action.BACK).setSingleList(list.build()).build()
    }

    private fun send(t: ReportType) {
        val l = Drive.loc
        if (l == null) {
            CarToast.makeText(carContext, "Waiting for GPS, so nothing was reported", CarToast.LENGTH_LONG).show()
            screenManager.pop(); return
        }
        Reports.add(t, l.latitude, l.longitude) { ok ->
            CarToast.makeText(carContext,
                if (ok) "${t.label} reported. Other drivers can see it." else "${t.label} saved on this phone only (no signal?)",
                CarToast.LENGTH_LONG).show()
        }
        Voice.say("${t.label} reported.")
        screenManager.pop()
    }
}

/** Asks if a driver report is still there; two "not there" votes hide it for everyone. */
class ReportCheckScreen(ctx: CarContext, private val r: Report, private val meters: Double) : Screen(ctx) {
    override fun onGetTemplate(): Template {
        val mins = ((System.currentTimeMillis() - r.at) / 60_000).coerceAtLeast(0)
        val ago = if (mins < 60) "$mins min ago" else "${mins / 60} h ago"
        return MessageTemplate.Builder("${r.type.label} reported $ago, ${Geo.fmt(meters)} away. Is it still there?")
            .setTitle(r.type.label)
            .setHeaderAction(Action.BACK)
            .addAction(Action.Builder().setTitle("Still there").setOnClickListener { screenManager.pop() }.build())
            .addAction(Action.Builder().setTitle("Not there").setBackgroundColor(CarColor.RED)
                .setOnClickListener {
                    Reports.notThere(r.id)
                    CarToast.makeText(carContext, "Thanks, marked not there", CarToast.LENGTH_SHORT).show()
                    screenManager.pop()
                }.build())
            .build()
    }
}
