package com.deezi.streetradar.car

import androidx.car.app.CarContext
import androidx.car.app.Screen
import androidx.car.app.model.Action
import androidx.car.app.model.ItemList
import androidx.car.app.model.Row
import androidx.car.app.model.SearchTemplate
import androidx.car.app.model.Template
import com.deezi.streetradar.core.*

/** Type or say a place or address; tap a result to start the route. */
class SearchScreen(ctx: CarContext) : Screen(ctx) {
    private var results: List<Place>? = null
    private var loading = false
    private var error: String? = null

    override fun onGetTemplate(): Template {
        val b = SearchTemplate.Builder(object : SearchTemplate.SearchCallback {
            override fun onSearchTextChanged(searchText: String) {}
            override fun onSearchSubmitted(searchText: String) { run(searchText) }
        })
            .setHeaderAction(Action.BACK)
            .setSearchHint("Place or address")
            .setShowKeyboardByDefault(results == null && Prefs.recents().isEmpty())
        if (loading) return b.setLoading(true).build()
        val list = ItemList.Builder()
        val items = results ?: Prefs.recents()
        list.setNoItemsMessage(error ?: if (results == null) "Search for a place or an address" else "Nothing found")
        val l = Drive.loc
        items.take(6).forEach { p ->
            val dist = if (l != null) Geo.fmt(Geo.dist(l.latitude, l.longitude, p.lat, p.lon)) else ""
            val line = listOf(dist, p.address).filter { it.isNotBlank() }.joinToString(" · ")
            val row = Row.Builder().setTitle(p.name).setOnClickListener { go(p) }
            if (line.isNotBlank()) row.addText(line)
            list.addItem(row.build())
        }
        return b.setItemList(list.build()).build()
    }

    private fun run(text: String) {
        if (text.isBlank()) return
        loading = true; error = null; invalidate()
        val l = Drive.loc
        Drive.bg.execute {
            val r = try { Places.search(text, l?.latitude, l?.longitude) } catch (e: Exception) { null }
            Drive.main.post {
                loading = false
                if (r == null) error = "Search didn't answer (no signal?)"
                results = r?.sortedBy { it.meters } ?: emptyList()
                invalidate()
            }
        }
    }

    private fun go(p: Place) {
        Nav.start(p)
        screenManager.popToRoot()
    }
}
