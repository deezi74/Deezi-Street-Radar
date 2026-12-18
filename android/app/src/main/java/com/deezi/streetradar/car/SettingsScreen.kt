package com.deezi.streetradar.car

import androidx.car.app.CarContext
import androidx.car.app.Screen
import androidx.car.app.model.Action
import androidx.car.app.model.ItemList
import androidx.car.app.model.ListTemplate
import androidx.car.app.model.Row
import androidx.car.app.model.Template
import androidx.car.app.model.Toggle
import com.deezi.streetradar.core.*
import org.json.JSONArray

class SettingsScreen(ctx: CarContext, private val renderer: MapRenderer) : Screen(ctx) {
    override fun onGetTemplate(): Template {
        val list = ItemList.Builder()
        list.addItem(Row.Builder().setTitle("Map look").addText(ThemeScreen.name(carContext, Prefs.theme))
            .setOnClickListener { screenManager.push(ThemeScreen(carContext, renderer)) }.setBrowsable(true).build())
        list.addItem(toggle("Voice alerts", "Turns and cameras ahead", Prefs.voice) { Prefs.voice = it; if (!it) Voice.stop() })
        list.addItem(toggle("3D view", "Tilted map that turns with you", Prefs.threeD) { Prefs.threeD = it; renderer.recenter() })
        list.addItem(toggle("Satellite photos", "Needs a signal", Prefs.satellite) { Prefs.satellite = it; renderer.reloadStyle() })
        list.addItem(toggle("Other cameras", "Traffic and other cameras", Prefs.showOther) { Prefs.showOther = it; Drive.notifyUi() })
        list.addItem(toggle("Compatibility drawing", "Try this if the car map stays blank. Unplug and plug in again after.", Prefs.textureMode) { Prefs.textureMode = it })
        return ListTemplate.Builder().setTitle("Settings").setHeaderAction(Action.BACK).setSingleList(list.build()).build()
    }

    private fun toggle(title: String, text: String, on: Boolean, set: (Boolean) -> Unit): Row =
        Row.Builder().setTitle(title).addText(text).setToggle(Toggle.Builder { v -> set(v); invalidate() }.setChecked(on).build()).build()
}

class ThemeScreen(ctx: CarContext, private val renderer: MapRenderer) : Screen(ctx) {
    override fun onGetTemplate(): Template {
        val list = ItemList.Builder()
        themes(carContext).forEach { (id, name) ->
            val row = Row.Builder().setTitle(name).setOnClickListener {
                Prefs.theme = id; renderer.reloadStyle(); screenManager.pop()
            }
            if (id == Prefs.theme) row.addText("Selected")
            list.addItem(row.build())
        }
        return ListTemplate.Builder().setTitle("Map look").setHeaderAction(Action.BACK).setSingleList(list.build()).build()
    }

    companion object {
        fun themes(ctx: CarContext): List<Pair<String, String>> = try {
            val a = JSONArray(ctx.assets.open("styles/themes.json").bufferedReader().use { it.readText() })
            (0 until a.length()).map { Pair(a.getJSONObject(it).getString("id"), a.getJSONObject(it).getString("name")) }
        } catch (_: Exception) { listOf(Pair("night", "Neon night")) }

        fun name(ctx: CarContext, id: String) = themes(ctx).firstOrNull { it.first == id }?.second ?: id
    }
}
