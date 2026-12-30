package com.deezi.streetradar.car

import androidx.car.app.CarContext
import androidx.car.app.Screen
import androidx.car.app.model.Action
import androidx.car.app.model.ItemList
import androidx.car.app.model.ListTemplate
import androidx.car.app.model.Row
import androidx.car.app.model.Template
import com.deezi.streetradar.core.*

/** Quick places like the web app's chips: gas, food, coffee, hotels, police, and the radar list. */
class PlacesScreen(ctx: CarContext) : Screen(ctx) {
    override fun onGetTemplate(): Template {
        val list = ItemList.Builder()
        list.addItem(Row.Builder().setTitle("Radar: cameras, police and reports near you")
            .setOnClickListener { screenManager.push(RadarListScreen(carContext)) }.setBrowsable(true).build())
        for (c in Places.Category.values()) {
            list.addItem(Row.Builder().setTitle(c.title)
                .setOnClickListener { screenManager.push(NearbyScreen(carContext, c)) }.setBrowsable(true).build())
        }
        return ListTemplate.Builder().setTitle("Places").setHeaderAction(Action.BACK).setSingleList(list.build()).build()
    }
}

class NearbyScreen(ctx: CarContext, private val cat: Places.Category) : Screen(ctx) {
    private var items: List<Place>? = null
    private var error: String? = null

    init { load() }

    private fun load() {
        val l = Drive.loc
        if (l == null) { error = "Waiting for GPS"; items = emptyList(); return }
        Drive.bg.execute {
            val r = try { Places.nearby(cat, l.latitude, l.longitude) } catch (_: Exception) { null }
            Drive.main.post {
                if (r == null) error = "Couldn't load places (no signal?)"
                items = r ?: emptyList(); invalidate()
            }
        }
    }

    override fun onGetTemplate(): Template {
        val b = ListTemplate.Builder().setTitle(cat.title).setHeaderAction(Action.BACK)
        val its = items ?: return b.setLoading(true).build()
        val list = ItemList.Builder().setNoItemsMessage(error ?: "None found nearby")
        its.take(6).forEach { p ->
            val row = Row.Builder().setTitle(p.name).addText(listOf(Geo.fmt(p.meters), p.address).filter { it.isNotBlank() }.joinToString(" · "))
                .setOnClickListener { Nav.start(p); screenManager.popToRoot() }
            list.addItem(row.build())
        }
        return b.setSingleList(list.build()).build()
    }
}

/** Cameras and police stations within about 2 miles, nearest first. */
class RadarListScreen(ctx: CarContext) : Screen(ctx) {
    override fun onGetTemplate(): Template {
        val l = Drive.loc
        val list = ItemList.Builder().setNoItemsMessage(if (l == null) "Waiting for GPS" else "No cameras, police or reports within 2 miles")
        if (l != null) {
            // driver reports first, nearest first; tap one to say if it's still there
            Reports.alive()
                .map { Pair(it, Geo.dist(l.latitude, l.longitude, it.lat, it.lon)) }
                .filter { it.second < 3219 }
                .sortedBy { it.second }
                .take(3)
                .forEach { (r, d) ->
                    list.addItem(Row.Builder().setTitle("${r.type.label} reported")
                        .addText(Geo.fmt(d) + " · tap if it's gone")
                        .setOnClickListener { screenManager.push(ReportCheckScreen(carContext, r, d)) }
                        .build())
                }
            Drive.spots.filter { !it.kind.other || Prefs.showOther }
                .map { Pair(it, Geo.dist(l.latitude, l.longitude, it.lat, it.lon)) }
                .filter { it.second < 3219 }
                .sortedBy { it.second }
                .take(6 - Reports.alive().count { Geo.dist(l.latitude, l.longitude, it.lat, it.lon) < 3219 }.coerceAtMost(3))
                .forEach { (s, d) ->
                    list.addItem(Row.Builder().setTitle(s.kind.label)
                        .addText(Geo.fmt(d) + if (s.name != s.kind.label) " · " + s.name else "")
                        .setOnClickListener { Nav.start(Place(s.kind.label, s.name, s.lat, s.lon)); screenManager.popToRoot() }
                        .build())
                }
        }
        return ListTemplate.Builder().setTitle("Radar · 2 miles").setHeaderAction(Action.BACK).setSingleList(list.build()).build()
    }
}
