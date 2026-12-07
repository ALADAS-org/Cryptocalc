// ====================================================================================
// =================================   gui_utils.js   =================================
// ====================================================================================
"use strict";

// https://marcelodolza.github.io/iziToast/  
class GuiUtils {
	static ShowInfoDialog( msg ) {
		iziToast.destroy();
		
		let options = {
			iconUrl:         './icons/Cryptocalc_Icon.png',
			position:        'center',
			backgroundColor: 'lightblue',
			message:         msg,
			maxWidth:        450, layout: 2,
			timeout:         false, 
			progressBar: 	false,
			zindex:          999,
		};
		
		iziToast.info( options );
	} // GuiUtils.ShowInfoDialog()
	
	static ShowQuestionDialog( msg, args ) {
		iziToast.destroy();
		
		let bg_color = 'lightblue';
		
		let close_button_label   = "OK";
		let feature_handler      = undefined;
		let feature_button_label = undefined;
		
		if ( args != undefined ) {
			let close_button_label_value = args["CloseButtonLabel"];
			if ( close_button_label_value != undefined ) {
				close_button_label = close_button_label_value;
			}
			
			if ( args["BackgroundColor"] != undefined ) {
				bg_color = args["BackgroundColor"];
			}
		}
		
		let buttons_value = [
			[ '<button>' + close_button_label + '</button>', 
			  async (instance, toast) => {
				instance.hide( { transitionOut: 'fadeOutUp'	}, toast, close_button_label);
			  }
			]
		];
		
		if ( args != undefined ) {
			feature_button_label = args["FeatureButtonlabel"];
			feature_handler      = args["feature handler"];
			if ( feature_button_label != undefined && feature_handler != undefined ) {
				let feature_button_value = 
					[ '<button>' + feature_button_label + '</button>', 
				      async (instance, toast) => {
						feature_handler();
						instance.hide( { transitionOut: 'fadeOutUp'	}, toast, feature_button_label);
				      }
				    ];
				buttons_value.unshift( feature_button_value );
			}
		}
		
		let options = {
			iconUrl:         './icons/Cryptocalc_Icon.png',
			timeout: false, progressBar: false, overlay: true, close: false,
			backgroundColor: bg_color,
			displayMode:     'once',
			id:              'question',
			zindex:          999,
			message:         msg,
			position:        'center',
			buttons:         buttons_value
		};
		
		iziToast.question( options );
	} // GuiUtils.ShowQuestionDialog()

	static ShowErrorDialog( msg ) {
		GuiUtils.ShowQuestionDialog( msg, { "CloseButtonLabel": "OK", "BackgroundColor": ERROR_DIALOG_BG_COLOR } );
	} // GuiUtils.ShowErrorDialog()

	// Words of a typed or pasted phrase separated by one space (plan 2.5): same rule as
	// Bip39Utils.NormalizeMnemonics (the Renderer does not load bip39_utils.js)
	static NormalizeMnemonics( mnemonics ) {
		if ( typeof mnemonics !== 'string' )  return mnemonics;
		return mnemonics.trim().split(/\s+/).join(' ');
	} // GuiUtils.NormalizeMnemonics()

	// 'msg' with its '{name}' fields replaced by the values of 'args' (e.g. { word, position })
	static FormatMessage( msg, args ) {
		if ( args == undefined )  return msg;
		return msg.replace( /\{(\w+)\}/g, (field, name) => ( args[name] != undefined ) ? String( args[name] ) : field );
	} // GuiUtils.FormatMessage()

	// Message of an invalid secret phrase: { msg_id, args } (plan 2.3)
	//  - 'validation': result of window.ipcMain.ValidateMnemonics() ({ valid: false, reason, word, position })
	//  - an unknown word in a phrase of another language gives NOT_SAME_LANG_MSGID
	// NB: 'args.word' is a part of a secret: display it, never trace it
	static async GetInvalidMnemonicsMsg( mnemonics, validation ) {
		if ( validation.reason == MNEMONICS_ERROR_REASON.UNKNOWN_WORD ) {
			let paste_lang = await window.ipcMain.GuessMnemonicsLang( { mnemonics } );
			if ( paste_lang != '' )  return { msg_id: NOT_SAME_LANG_MSGID, args: {} };
		}
		return { msg_id: MNEMONICS_ERROR_MSGIDS[validation.reason],
		         args:   { word: validation.word, position: validation.position } };
	} // GuiUtils.GetInvalidMnemonicsMsg()
} // GuiUtils class